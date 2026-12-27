import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AuthenticatedRequest,
  createSession,
  getEnvAdminPasscode,
  hashPassword,
  isDemoLoginEnabled,
  requireAuth,
  requirePermission,
  resolveSessionUser,
  revokeSession,
  revokeSessionsForUser,
  timingSafeStringEqual,
  verifyPassword,
} from './server/auth';
import { getStore, persistStore } from './server/store';
import {
  DATE_RE,
  TIME_RE,
  canUserReceiveNotification,
  computeRoomStatus,
  detectBookingConflict,
  detectSlotConflict,
  findMatchingOpenIssue,
  formatOverrideTimeWindow,
  getCurrentCampusClock,
  getInitialCampusSlot,
  hasPermission,
  isValidTimeRange,
  mergeIssueReport,
  parseTimetableInput,
  sanitizeUser,
} from './shared/logic';
import {
  ALL_PERMISSIONS,
  AppNotification,
  BookingRequest,
  DAYS_OF_WEEK,
  DayOfWeek,
  EquipmentIssue,
  ISSUE_CATEGORIES,
  IssueCategory,
  IssueStatus,
  ManualOverride,
  NotificationKind,
  Permission,
  ServerEvent,
  TimetableSlot,
  UserRecord,
  UserRole,
} from './shared/types';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const VALID_ROLES: UserRole[] = ['student', 'committee', 'faculty', 'staff', 'admin'];
const VALID_PERMISSIONS = new Set<string>(ALL_PERMISSIONS.map((p) => p.key));
const VALID_OVERRIDES: ManualOverride[] = ['none', 'free', 'occupied', 'maintenance'];
const VALID_ISSUE_STATUSES: IssueStatus[] = ['open', 'in_progress', 'resolved'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Security headers (keep iframe embedding intact for preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface AuthedSocket {
  ws: WebSocket;
  userId: string;
}

const activeSockets = new Set<AuthedSocket>();

wss.on('connection', (ws) => {
  let authed: AuthedSocket | null = null;

  const authTimer = setTimeout(() => {
    if (!authed && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'auth:error', message: 'Authentication timeout' } satisfies ServerEvent));
      ws.close(4001, 'Auth timeout');
    }
  }, 6000);

  ws.on('message', (raw) => {
    try {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (text.length > 4096) return;
      const msg = JSON.parse(text) as { type?: string; token?: string };

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong' } satisfies ServerEvent));
        }
        return;
      }

      if (msg.type === 'auth') {
        const user = resolveSessionUser(msg.token);
        if (!user) {
          ws.send(JSON.stringify({ type: 'auth:error', message: 'Invalid session token' } satisfies ServerEvent));
          ws.close(4003, 'Unauthorized');
          return;
        }
        clearTimeout(authTimer);
        if (!authed) {
          authed = { ws, userId: user.id };
          activeSockets.add(authed);
        } else {
          authed.userId = user.id;
        }
        ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id } satisfies ServerEvent));
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    clearTimeout(authTimer);
    if (authed) {
      activeSockets.delete(authed);
      authed = null;
    }
  });
});

function broadcast(event: ServerEvent, onlyUserId?: string): void {
  const payload = JSON.stringify(event);
  for (const client of activeSockets) {
    if (onlyUserId && client.userId !== onlyUserId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function broadcastUserEvent(event: ServerEvent, affectedUserId?: string): void {
  const db = getStore();
  const payload = JSON.stringify(event);
  for (const client of activeSockets) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (affectedUserId && client.userId === affectedUserId) {
      client.ws.send(payload);
      continue;
    }
    const u = db.users.find((item) => item.id === client.userId);
    if (u && hasPermission(u, 'manage_users')) {
      client.ws.send(payload);
    }
  }
}

function pushNotification(input: {
  kind: NotificationKind;
  title: string;
  message: string;
  roomId?: string;
  createdBy: string;
  actorId?: string;
  targetRoles?: UserRole[];
}): AppNotification {
  const db = getStore();
  const notif: AppNotification = {
    id: `notif-${crypto.randomUUID().slice(0, 8)}`,
    kind: input.kind,
    title: input.title,
    message: input.message,
    roomId: input.roomId,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    readBy: input.actorId ? [input.actorId] : [],
    targetRoles: input.targetRoles,
  };
  db.notifications.unshift(notif);
  if (db.notifications.length > 80) {
    db.notifications = db.notifications.slice(0, 80);
  }
  const payload = JSON.stringify({ type: 'notification:new', notification: notif } satisfies ServerEvent);
  for (const client of activeSockets) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    const recipient = db.users.find((u) => u.id === client.userId);
    if (!recipient || !recipient.active) continue;
    if (canUserReceiveNotification(recipient, notif)) {
      client.ws.send(payload);
    }
  }
  return notif;
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidDay(value: unknown): value is DayOfWeek {
  return typeof value === 'string' && (DAYS_OF_WEEK as readonly string[]).includes(value);
}

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (VALID_ROLES as readonly string[]).includes(value);
}

function normalizePermissions(raw: unknown): Permission[] {
  if (!Array.isArray(raw)) return ['view_availability'];
  const unique = new Set<Permission>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_PERMISSIONS.has(item)) {
      unique.add(item as Permission);
    }
  }
  unique.add('view_availability');
  return Array.from(unique);
}

// ============================================================================
// Public endpoints (aggregate counts only, no PII)
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/public/summary', (_req, res) => {
  const db = getStore();
  const slot = getInitialCampusSlot();
  const computed = db.rooms.map((room) =>
    computeRoomStatus(room, db.timetableSlots, db.bookingRequests, db.equipmentIssues, slot),
  );
  const freeRooms = computed.filter((r) => r.state === 'free').length;
  const occupiedRooms = computed.filter((r) => r.state === 'occupied').length;
  const pendingOrMaintenanceRooms = computed.filter(
    (r) => r.state === 'pending' || r.state === 'maintenance',
  ).length;
  const openIssueClusters = db.equipmentIssues.filter((i) => i.status !== 'resolved').length;

  res.json({
    totalRooms: db.rooms.length,
    freeRooms,
    occupiedRooms,
    pendingOrMaintenanceRooms,
    floors: 4,
    openIssueClusters,
    activeDay: slot.day,
    activeTime: slot.time,
    isLiveNow: slot.isLiveNow,
  });
});

app.get('/api/auth/setup-status', (_req, res) => {
  const db = getStore();
  const envPass = getEnvAdminPasscode();
  const hasAdminHash = db.users.some((u) => u.role === 'admin' && Boolean(u.passwordHash));
  const primaryAdmin = db.users.find((u) => u.role === 'admin');
  res.json({
    adminConfigured: Boolean(envPass) || db.adminClaimed || hasAdminHash,
    adminEnvLocked: Boolean(envPass),
    demoLoginEnabled: isDemoLoginEnabled(),
    suggestedAdminEmail: primaryAdmin?.email ?? 'ashwiny07.12@gmail.com',
  });
});

// ============================================================================
// Auth endpoints
// ============================================================================
app.post('/api/auth/claim-admin', (req, res) => {
  const db = getStore();
  if (getEnvAdminPasscode()) {
    res.status(403).json({ error: 'Administrator passcode is managed via server environment settings.' });
    return;
  }
  const alreadyClaimed =
    db.adminClaimed || db.users.some((u) => u.role === 'admin' && Boolean(u.passwordHash));
  if (alreadyClaimed) {
    res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
    return;
  }

  const email = cleanString(req.body?.email, 120).toLowerCase();
  const name = cleanString(req.body?.name, 80);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid administrator email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
    return;
  }

  let adminUser = db.users.find((u) => u.id === 'u-admin-1') ?? db.users.find((u) => u.role === 'admin');
  const existingEmailOwner = db.users.find((u) => u.email.toLowerCase() === email && u.id !== adminUser?.id);
  if (existingEmailOwner) {
    res.status(409).json({ error: 'That email belongs to an existing account.' });
    return;
  }

  if (adminUser) {
    adminUser.email = email;
    if (name) adminUser.name = name;
    adminUser.passwordHash = hashPassword(password);
    adminUser.active = true;
    adminUser.role = 'admin';
    adminUser.permissions = normalizePermissions([...db.rolePermissions.admin, 'manage_users']);
  } else {
    adminUser = {
      id: `u-admin-${crypto.randomUUID().slice(0, 6)}`,
      name: name || 'Campus Administrator',
      email,
      role: 'admin',
      department: 'Campus Operations',
      permissions: normalizePermissions([...db.rolePermissions.admin, 'manage_users']),
      active: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.users.unshift(adminUser);
  }

  adminUser.lastLoginAt = new Date().toISOString();
  db.adminClaimed = true;
  persistStore(db);

  const token = createSession(adminUser.id);
  res.status(201).json({ token, user: sanitizeUser(adminUser) });
});

app.post('/api/auth/login', (req, res) => {
  const db = getStore();
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const portal = cleanString(req.body?.portal, 20);

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!user.active) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const envPass = getEnvAdminPasscode();
  let authenticated = false;

  if (user.role === 'admin' && envPass) {
    // Configured ADMIN_PASSCODE always overrides any claimed fallback hash for admin login
    authenticated = timingSafeStringEqual(password, envPass);
  } else if (user.passwordHash) {
    authenticated = verifyPassword(password, user.passwordHash);
  }

  if (!authenticated) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (portal === 'student' && user.role !== 'student') {
    res.status(403).json({
      error: `This email belongs to a ${user.role} account. Please switch to the Admin tab to sign in.`,
    });
    return;
  }
  if (portal === 'admin' && user.role === 'student') {
    res.status(403).json({
      error: 'This email belongs to a student account. Please switch to the Student tab to sign in.',
    });
    return;
  }

  user.lastLoginAt = new Date().toISOString();
  persistStore(db);

  const token = createSession(user.id);
  res.json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/register', (req, res) => {
  const db = getStore();
  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const department = cleanString(req.body?.department, 80) || 'General Studies';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const requestedRole = req.body?.role === undefined ? 'student' : cleanString(req.body.role, 20);

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid campus email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (requestedRole !== 'student' && requestedRole !== 'faculty' && requestedRole !== 'staff') {
    res.status(400).json({
      error: 'New accounts can register as Student, Faculty, or Staff only.',
    });
    return;
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  // Self-registration supports student (view-only + alerts) or faculty/staff (availability updates).
  // Administrator access is never granted via self-registration.
  const role: 'student' | 'faculty' | 'staff' = requestedRole;
  const nowIso = new Date().toISOString();
  const newUser: UserRecord = {
    id: `u-${crypto.randomUUID().slice(0, 8)}`,
    name,
    email,
    role,
    department,
    permissions: [...db.rolePermissions[role]],
    active: true,
    passwordHash: hashPassword(password),
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };

  db.users.push(newUser);
  persistStore(db);

  const token = createSession(newUser.id);
  broadcastUserEvent({ type: 'user:updated', user: sanitizeUser(newUser) }, newUser.id);
  res.status(201).json({ token, user: sanitizeUser(newUser) });
});

app.post('/api/auth/demo-session', (req, res) => {
  if (!isDemoLoginEnabled()) {
    res.status(403).json({ error: 'Preview role sign-in is disabled.' });
    return;
  }
  const role = cleanString(req.body?.role, 32);
  const allowedDemoRoles = ['student', 'committee', 'faculty', 'staff'] as const;
  if (!(allowedDemoRoles as readonly string[]).includes(role)) {
    res.status(400).json({ error: 'Choose student, committee, faculty, or staff preview access.' });
    return;
  }
  const db = getStore();
  const user =
    db.users.find((u) => u.isDemo && u.role === role && u.active) ??
    db.users.find((u) => u.role === role && u.active);
  if (!user) {
    res.status(404).json({ error: 'No active preview account found for this role.' });
    return;
  }
  const token = createSession(user.id);
  res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: sanitizeUser(req.authUser!) });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authToken) revokeSession(req.authToken);
  res.json({ ok: true });
});

// ============================================================================
// Bootstrap workspace snapshot (all live tables scoped to caller permissions)
// ============================================================================
app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getStore();
  const caller = req.authUser!;
  const isAdmin = hasPermission(caller, 'manage_users');

  // Non-admins only receive basic faculty/staff name + id directory for schedule display (no emails)
  const directory = db.users
    .filter((u) => u.active && (u.role === 'faculty' || u.role === 'staff' || u.role === 'admin'))
    .map((u) => ({ id: u.id, name: u.name, role: u.role, department: u.department }));

  res.json({
    user: sanitizeUser(caller),
    rooms: db.rooms,
    timetableSlots: db.timetableSlots,
    bookingRequests: db.bookingRequests,
    equipmentIssues: db.equipmentIssues,
    notifications: db.notifications.filter((n) => canUserReceiveNotification(caller, n)),
    directory,
    ...(isAdmin
      ? {
          users: db.users.map(sanitizeUser),
          rolePermissions: db.rolePermissions,
        }
      : {}),
  });
});

// ============================================================================
// Rooms & Availability (Slide 4: GET /availability)
// ============================================================================
app.get('/api/availability', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getStore();
  const clock = getCurrentCampusClock();
  const dayParam = typeof req.query.day === 'string' && isValidDay(req.query.day) ? req.query.day : clock.day;
  const timeParam =
    typeof req.query.time === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(req.query.time)
      ? req.query.time
      : clock.time;
  const dateParam =
    typeof req.query.date === 'string' && DATE_RE.test(req.query.date) ? req.query.date : clock.date;

  const computed = db.rooms.map((room) =>
    computeRoomStatus(room, db.timetableSlots, db.bookingRequests, db.equipmentIssues, {
      day: dayParam,
      time: timeParam,
      date: dateParam,
    }),
  );

  res.json({ day: dayParam, time: timeParam, date: dateParam, rooms: computed });
});

app.patch(
  '/api/rooms/:id/availability',
  requireAuth,
  requirePermission('change_availability', 'manage_allocations'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const room = db.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    const override = req.body?.manualOverride;
    if (typeof override !== 'string' || !(VALID_OVERRIDES as readonly string[]).includes(override)) {
      res.status(400).json({ error: 'Invalid availability status.' });
      return;
    }

    const note = cleanString(req.body?.overrideNote, 180);
    const rawStart = cleanString(req.body?.overrideStartTime, 10);
    const rawUntil = cleanString(req.body?.overrideUntil, 10);
    const actor = req.authUser!;

    if (override !== 'none') {
      if (rawStart && !TIME_RE.test(rawStart)) {
        res.status(400).json({ error: 'Start time must be in HH:MM format.' });
        return;
      }
      if (rawUntil && !TIME_RE.test(rawUntil)) {
        res.status(400).json({ error: 'End time must be in HH:MM format.' });
        return;
      }
      if (rawStart && rawUntil && !isValidTimeRange(rawStart, rawUntil)) {
        res.status(400).json({ error: 'End time must be after start time.' });
        return;
      }
    }

    room.manualOverride = override as ManualOverride;
    room.overrideNote = override === 'none' ? '' : note;
    room.overrideStartTime = override === 'none' ? '' : rawStart;
    room.overrideUntil = override === 'none' ? '' : rawUntil;
    room.overrideBy = override === 'none' ? '' : actor.name;
    room.overrideUpdatedAt = new Date().toISOString();

    persistStore(db);
    broadcast({ type: 'room:updated', room });

    const labelMap: Record<ManualOverride, string> = {
      none: 'Auto timetable mode',
      free: 'Free',
      occupied: 'Occupied',
      maintenance: 'Maintenance',
    };
    const roomTitle = room.category === 'classroom' ? `Room ${room.roomNumber}` : `${room.name} (${room.roomNumber})`;
    const timeWindow = override === 'none' ? '' : formatOverrideTimeWindow(rawStart, rawUntil);
    const detailSuffix = [timeWindow ? `(${timeWindow})` : '', note ? `— ${note}` : '']
      .filter(Boolean)
      .join(' ');
    pushNotification({
      kind: 'availability',
      title: `${roomTitle} set to ${labelMap[room.manualOverride]}`,
      message: `${actor.name} updated ${roomTitle} to ${labelMap[room.manualOverride]}${detailSuffix ? ` ${detailSuffix}` : ''}.`,
      roomId: room.id,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['student'],
    });

    res.json({ room });
  },
);

app.patch(
  '/api/rooms/:id',
  requireAuth,
  requirePermission('manage_allocations'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const room = db.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    const name = cleanString(req.body?.name, 60);
    const capacity = Number(req.body?.capacity);
    if (name.length >= 2) room.name = name;
    if (Number.isFinite(capacity) && capacity >= 5 && capacity <= 300) {
      room.capacity = Math.round(capacity);
    }
    if (Array.isArray(req.body?.amenities)) {
      room.amenities = req.body.amenities
        .map((a: unknown) => cleanString(a, 32))
        .filter(Boolean)
        .slice(0, 10);
    }

    persistStore(db);
    broadcast({ type: 'room:updated', room });
    res.json({ room });
  },
);

// ============================================================================
// Timetable & Faculty Schedule CRUD
// ============================================================================
app.get('/api/timetable', requireAuth, (_req, res) => {
  res.json({ timetableSlots: getStore().timetableSlots });
});

app.post(
  '/api/timetable',
  requireAuth,
  requirePermission('edit_schedule', 'manage_allocations'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const roomId = cleanString(req.body?.roomId, 60);
    const dayOfWeek = req.body?.dayOfWeek;
    const startTime = cleanString(req.body?.startTime, 10);
    const endTime = cleanString(req.body?.endTime, 10);
    const subject = cleanString(req.body?.subject, 100);
    const division = cleanString(req.body?.division, 40) || 'General';
    const requestedFacultyId = cleanString(req.body?.facultyId, 60);

    const room = db.rooms.find((r) => r.id === roomId);
    if (!room) {
      res.status(400).json({ error: 'Please select a valid room or lab.' });
      return;
    }
    if (!isValidDay(dayOfWeek)) {
      res.status(400).json({ error: 'Please select a valid day (Mon–Sat).' });
      return;
    }
    if (!isValidTimeRange(startTime, endTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }
    if (subject.length < 2) {
      res.status(400).json({ error: 'Please enter a subject or session title.' });
      return;
    }

    const conflict = detectSlotConflict({ roomId, dayOfWeek, startTime, endTime }, db.timetableSlots);
    if (conflict) {
      res.status(409).json({
        error: `Conflict with ${conflict.subject} (${conflict.division}, ${conflict.startTime}–${conflict.endTime}).`,
      });
      return;
    }

    let facultyId = actor.id;
    let facultyName = actor.name;
    if (
      requestedFacultyId &&
      (hasPermission(actor, 'manage_allocations') || hasPermission(actor, 'manage_users'))
    ) {
      const targetFac = db.users.find((u) => u.id === requestedFacultyId);
      if (targetFac) {
        facultyId = targetFac.id;
        facultyName = targetFac.name;
      }
    }

    const slot: TimetableSlot = {
      id: `slot-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      dayOfWeek,
      startTime,
      endTime,
      subject,
      division,
      facultyId,
      facultyName,
      status: 'scheduled',
    };

    db.timetableSlots.push(slot);
    persistStore(db);
    broadcast({ type: 'schedule:changed', slots: db.timetableSlots });

    const roomTitle = room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name;
    pushNotification({
      kind: 'schedule',
      title: `New class scheduled in ${roomTitle}`,
      message: `${subject} (${division}) added for ${dayOfWeek}, ${startTime}–${endTime} by ${actor.name}.`,
      roomId: room.id,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['student'],
    });

    res.status(201).json({ slot });
  },
);

app.patch(
  '/api/timetable/:id',
  requireAuth,
  requirePermission('edit_schedule', 'manage_allocations'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const slot = db.timetableSlots.find((s) => s.id === req.params.id);
    if (!slot) {
      res.status(404).json({ error: 'Schedule slot not found.' });
      return;
    }

    const canManageAny =
      hasPermission(actor, 'manage_allocations') || hasPermission(actor, 'manage_users');
    if (!canManageAny && slot.facultyId !== actor.id) {
      res.status(403).json({ error: 'You can only update your own teaching schedule slots.' });
      return;
    }

    const nextRoomId = req.body?.roomId ? cleanString(req.body.roomId, 60) : slot.roomId;
    const nextDay = req.body?.dayOfWeek ? req.body.dayOfWeek : slot.dayOfWeek;
    const nextStart = req.body?.startTime ? cleanString(req.body.startTime, 10) : slot.startTime;
    const nextEnd = req.body?.endTime ? cleanString(req.body.endTime, 10) : slot.endTime;
    const nextSubject = req.body?.subject !== undefined ? cleanString(req.body.subject, 100) : slot.subject;
    const nextDivision = req.body?.division !== undefined ? cleanString(req.body.division, 40) : slot.division;
    const nextStatus = req.body?.status ?? slot.status;

    const room = db.rooms.find((r) => r.id === nextRoomId);
    if (!room) {
      res.status(400).json({ error: 'Invalid room selected.' });
      return;
    }
    if (!isValidDay(nextDay)) {
      res.status(400).json({ error: 'Invalid day selected.' });
      return;
    }
    if (!isValidTimeRange(nextStart, nextEnd)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }
    if (nextSubject.length < 2) {
      res.status(400).json({ error: 'Subject cannot be empty.' });
      return;
    }
    if (!['scheduled', 'cancelled', 'rescheduled'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid slot status.' });
      return;
    }

    if (nextStatus !== 'cancelled') {
      const conflict = detectSlotConflict(
        { id: slot.id, roomId: nextRoomId, dayOfWeek: nextDay, startTime: nextStart, endTime: nextEnd },
        db.timetableSlots,
      );
      if (conflict) {
        res.status(409).json({
          error: `Conflict with ${conflict.subject} (${conflict.division}, ${conflict.startTime}–${conflict.endTime}).`,
        });
        return;
      }
    }

    const prevStatus = slot.status;
    const prevRoomId = slot.roomId;
    slot.roomId = nextRoomId;
    slot.dayOfWeek = nextDay;
    slot.startTime = nextStart;
    slot.endTime = nextEnd;
    slot.subject = nextSubject;
    slot.division = nextDivision || 'General';
    slot.status = nextStatus;

    persistStore(db);
    broadcast({ type: 'schedule:changed', slots: db.timetableSlots });

    const roomTitle = room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name;
    let title = `Schedule updated: ${slot.subject}`;
    let message = `${actor.name} updated ${slot.subject} (${slot.division}) to ${slot.dayOfWeek} ${slot.startTime}–${slot.endTime} in ${roomTitle}.`;
    if (prevStatus !== 'cancelled' && slot.status === 'cancelled') {
      title = `Class cancelled: ${slot.subject}`;
      message = `${actor.name} cancelled ${slot.subject} (${slot.division}, ${slot.dayOfWeek} ${slot.startTime}–${slot.endTime}). ${roomTitle} is now open.`;
    } else if (prevRoomId !== slot.roomId) {
      const oldRoom = db.rooms.find((r) => r.id === prevRoomId);
      const oldTitle = oldRoom
        ? oldRoom.category === 'classroom'
          ? `Room ${oldRoom.roomNumber}`
          : oldRoom.name
        : 'previous room';
      title = `Room reassigned: ${slot.subject}`;
      message = `${actor.name} moved ${slot.subject} (${slot.division}) from ${oldTitle} to ${roomTitle}.`;
    }

    pushNotification({
      kind: 'schedule',
      title,
      message,
      roomId: room.id,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['student'],
    });

    res.json({ slot });
  },
);

app.delete(
  '/api/timetable/:id',
  requireAuth,
  requirePermission('edit_schedule', 'manage_allocations'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const idx = db.timetableSlots.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Schedule slot not found.' });
      return;
    }
    const slot = db.timetableSlots[idx];
    const canManageAny =
      hasPermission(actor, 'manage_allocations') || hasPermission(actor, 'manage_users');
    if (!canManageAny && slot.facultyId !== actor.id) {
      res.status(403).json({ error: 'You can only remove your own schedule slots.' });
      return;
    }
    db.timetableSlots.splice(idx, 1);
    persistStore(db);
    broadcast({ type: 'schedule:changed', slots: db.timetableSlots });
    res.json({ ok: true });
  },
);

// ============================================================================
// Bulk Timetable Import (Slide 4: POST /import)
// ============================================================================
app.post(
  '/api/import',
  requireAuth,
  requirePermission('import_timetable'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.slice(0, 200_000) : '';
    const commit = Boolean(req.body?.commit);

    if (!rawText.trim()) {
      res.status(400).json({ error: 'Please upload a file or paste timetable rows first.' });
      return;
    }

    const parsed = parseTimetableInput(rawText, db.rooms, db.timetableSlots);
    const validRows = parsed.filter((r) => r.valid && r.roomId && r.dayOfWeek);

    if (!commit) {
      res.json({
        rows: parsed,
        validCount: validRows.length,
        invalidCount: parsed.length - validRows.length,
      });
      return;
    }

    const created: TimetableSlot[] = [];
    for (const row of validRows) {
      const matchedFaculty = db.users.find(
        (u) => u.name.toLowerCase().includes(row.facultyName.toLowerCase()) && u.role === 'faculty',
      );
      const slot: TimetableSlot = {
        id: `slot-${crypto.randomUUID().slice(0, 8)}`,
        roomId: row.roomId!,
        dayOfWeek: row.dayOfWeek!,
        startTime: row.startTime,
        endTime: row.endTime,
        subject: row.subject,
        division: row.division,
        facultyId: matchedFaculty?.id ?? actor.id,
        facultyName: matchedFaculty?.name ?? (row.facultyName !== 'TBA' ? row.facultyName : actor.name),
        status: 'scheduled',
      };
      db.timetableSlots.push(slot);
      created.push(slot);
    }

    if (created.length > 0) {
      persistStore(db);
      broadcast({ type: 'schedule:changed', slots: db.timetableSlots });
      pushNotification({
        kind: 'import',
        title: `Imported ${created.length} timetable ${created.length === 1 ? 'slot' : 'slots'}`,
        message: `${actor.name} imported ${created.length} recurring schedule entries (${parsed.length - created.length} skipped due to conflicts or errors).`,
        createdBy: actor.name,
        actorId: actor.id,
        targetRoles: ['student'],
      });
    }

    res.status(201).json({
      importedCount: created.length,
      skippedCount: parsed.length - created.length,
      rows: parsed,
    });
  },
);

// ============================================================================
// Bookings & Approvals (Slide 4: POST /bookings, PATCH /:id/decision)
// ============================================================================
app.get('/api/bookings', requireAuth, (_req, res) => {
  res.json({ bookingRequests: getStore().bookingRequests });
});

app.post(
  '/api/bookings',
  requireAuth,
  requirePermission('request_bookings', 'approve_bookings'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const roomId = cleanString(req.body?.roomId, 60);
    const date = cleanString(req.body?.date, 12);
    const startTime = cleanString(req.body?.startTime, 10);
    const endTime = cleanString(req.body?.endTime, 10);
    const purpose = cleanString(req.body?.purpose, 140);
    const organizer = cleanString(req.body?.organizer, 80) || actor.department || actor.name;

    const room = db.rooms.find((r) => r.id === roomId);
    if (!room) {
      res.status(400).json({ error: 'Please select a valid room.' });
      return;
    }
    if (!DATE_RE.test(date)) {
      res.status(400).json({ error: 'Please pick a valid booking date.' });
      return;
    }
    if (!isValidTimeRange(startTime, endTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }
    if (purpose.length < 3) {
      res.status(400).json({ error: 'Please describe the purpose of the booking.' });
      return;
    }

    const conflict = detectBookingConflict(
      { roomId, date, startTime, endTime },
      db.timetableSlots,
      db.bookingRequests,
    );
    if (conflict) {
      res.status(409).json({ error: conflict.summary });
      return;
    }

    const booking: BookingRequest = {
      id: `bk-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      date,
      startTime,
      endTime,
      purpose,
      organizer,
      requestedById: actor.id,
      requestedByName: actor.name,
      status: hasPermission(actor, 'approve_bookings') && req.body?.autoApprove === true ? 'approved' : 'pending',
      approvedBy:
        hasPermission(actor, 'approve_bookings') && req.body?.autoApprove === true ? actor.name : null,
      decisionNote: '',
      createdAt: new Date().toISOString(),
    };

    db.bookingRequests.unshift(booking);
    persistStore(db);
    broadcast({ type: 'booking:updated', booking });

    const roomTitle = room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name;
    pushNotification({
      kind: 'booking',
      title:
        booking.status === 'approved'
          ? `${roomTitle} reserved for ${organizer}`
          : `New booking request for ${roomTitle}`,
      message: `${actor.name} requested ${roomTitle} on ${date} (${startTime}–${endTime}) — ${purpose}.`,
      roomId: room.id,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['faculty', 'staff', 'admin'],
    });

    res.status(201).json({ booking });
  },
);

app.patch(
  '/api/bookings/:id/decision',
  requireAuth,
  requirePermission('approve_bookings'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const booking = db.bookingRequests.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking request not found.' });
      return;
    }

    const decision = req.body?.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    const decisionNote = cleanString(req.body?.decisionNote, 200);

    if (decision === 'approved') {
      const conflict = detectBookingConflict(
        {
          id: booking.id,
          roomId: booking.roomId,
          date: booking.date,
          startTime: booking.startTime,
          endTime: booking.endTime,
        },
        db.timetableSlots,
        db.bookingRequests,
      );
      if (conflict) {
        res.status(409).json({ error: `Cannot approve: ${conflict.summary}` });
        return;
      }
    }

    booking.status = decision;
    booking.approvedBy = actor.name;
    booking.decisionNote = decisionNote;

    persistStore(db);
    broadcast({ type: 'booking:updated', booking });

    const room = db.rooms.find((r) => r.id === booking.roomId);
    const roomTitle = room ? (room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name) : 'Room';
    pushNotification({
      kind: 'booking',
      title: `Booking ${decision}: ${roomTitle}`,
      message: `${actor.name} ${decision} "${booking.purpose}" (${booking.date}, ${booking.startTime}–${booking.endTime}).`,
      roomId: booking.roomId,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['committee', 'faculty', 'staff', 'admin'],
    });

    res.json({ booking });
  },
);

// ============================================================================
// Facility Health Issues (Slide 4: POST /issues, with auto-triage clustering)
// ============================================================================
app.get('/api/issues', requireAuth, (_req, res) => {
  res.json({ equipmentIssues: getStore().equipmentIssues });
});

app.post(
  '/api/issues',
  requireAuth,
  requirePermission('report_issues', 'resolve_issues'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const roomId = cleanString(req.body?.roomId, 60);
    const category = req.body?.category;
    const description = cleanString(req.body?.description, 320);

    const room = db.rooms.find((r) => r.id === roomId);
    if (!room) {
      res.status(400).json({ error: 'Please select a valid room.' });
      return;
    }
    if (typeof category !== 'string' || !(ISSUE_CATEGORIES as readonly string[]).includes(category)) {
      res.status(400).json({ error: 'Please select a valid issue category.' });
      return;
    }
    if (description.length < 4) {
      res.status(400).json({ error: 'Please describe the facility issue briefly.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const existing = findMatchingOpenIssue(db.equipmentIssues, roomId, category as IssueCategory);
    const roomTitle = room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name;

    if (existing) {
      const merged = mergeIssueReport(existing, actor.name, description, nowIso);
      const idx = db.equipmentIssues.findIndex((i) => i.id === existing.id);
      db.equipmentIssues[idx] = merged;
      persistStore(db);
      broadcast({ type: 'issue:updated', issue: merged });
      pushNotification({
        kind: 'issue',
        title: `${merged.reportCount} merged ${category} reports in ${roomTitle}`,
        message: `Auto-triage clustered a new ${category} report from ${actor.name} with the active ticket in ${roomTitle}.`,
        roomId: room.id,
        createdBy: 'Auto-Triage',
        actorId: actor.id,
        targetRoles: ['faculty', 'staff', 'admin'],
      });
      res.status(200).json({ issue: merged, merged: true });
      return;
    }

    const issue: EquipmentIssue = {
      id: `iss-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      category: category as IssueCategory,
      description,
      status: 'open',
      reportCount: 1,
      reporters: [actor.name],
      reportedById: actor.id,
      reportedByName: actor.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      resolvedAt: null,
    };

    db.equipmentIssues.unshift(issue);
    persistStore(db);
    broadcast({ type: 'issue:updated', issue });
    pushNotification({
      kind: 'issue',
      title: `${category} issue flagged in ${roomTitle}`,
      message: `${actor.name} reported: ${description}`,
      roomId: room.id,
      createdBy: actor.name,
      actorId: actor.id,
      targetRoles: ['faculty', 'staff', 'admin'],
    });

    res.status(201).json({ issue, merged: false });
  },
);

app.patch(
  '/api/issues/:id',
  requireAuth,
  requirePermission('resolve_issues'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const issue = db.equipmentIssues.find((i) => i.id === req.params.id);
    if (!issue) {
      res.status(404).json({ error: 'Issue ticket not found.' });
      return;
    }

    const status = req.body?.status;
    if (typeof status !== 'string' || !(VALID_ISSUE_STATUSES as readonly string[]).includes(status)) {
      res.status(400).json({ error: 'Invalid issue status.' });
      return;
    }

    const nowIso = new Date().toISOString();
    issue.status = status as IssueStatus;
    issue.updatedAt = nowIso;
    issue.resolvedAt = status === 'resolved' ? nowIso : null;

    persistStore(db);
    broadcast({ type: 'issue:updated', issue });

    if (status === 'resolved') {
      const room = db.rooms.find((r) => r.id === issue.roomId);
      const roomTitle = room ? (room.category === 'classroom' ? `Room ${room.roomNumber}` : room.name) : 'Room';
      pushNotification({
        kind: 'issue',
        title: `${issue.category} resolved in ${roomTitle}`,
        message: `${actor.name} marked the ${issue.category} issue in ${roomTitle} as resolved.`,
        roomId: issue.roomId,
        createdBy: actor.name,
        actorId: actor.id,
        targetRoles: ['faculty', 'staff', 'admin'],
      });
    }

    res.json({ issue });
  },
);

// ============================================================================
// Notifications
// ============================================================================
app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const caller = req.authUser!;
  res.json({
    notifications: getStore().notifications.filter((n) => canUserReceiveNotification(caller, n)),
  });
});

app.patch('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getStore();
  const caller = req.authUser!;
  for (const n of db.notifications) {
    if (canUserReceiveNotification(caller, n) && !n.readBy.includes(caller.id)) {
      n.readBy.push(caller.id);
    }
  }
  persistStore(db);
  res.json({ ok: true });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getStore();
  const userId = req.authUser!.id;
  const notif = db.notifications.find((n) => n.id === req.params.id);
  if (notif && !notif.readBy.includes(userId)) {
    notif.readBy.push(userId);
    persistStore(db);
  }
  res.json({ ok: true });
});

// ============================================================================
// Administrator User Roles & Permissions Dashboard
// ============================================================================
app.get('/api/admin/users', requireAuth, requirePermission('manage_users'), (_req, res) => {
  const db = getStore();
  res.json({
    users: db.users.map(sanitizeUser),
    rolePermissions: db.rolePermissions,
  });
});

app.post('/api/admin/users', requireAuth, requirePermission('manage_users'), (req: AuthenticatedRequest, res) => {
  const db = getStore();
  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const department = cleanString(req.body?.department, 80) || 'General';
  const role = req.body?.role;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid email address is required.' });
    return;
  }
  if (!isValidRole(role)) {
    res.status(400).json({ error: 'Valid role is required.' });
    return;
  }
  if (password && (password.length < 8 || password.length > 128)) {
    res.status(400).json({ error: 'Password must be at least 8 characters when set.' });
    return;
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  const permissions = Array.isArray(req.body?.permissions)
    ? normalizePermissions(req.body.permissions)
    : [...db.rolePermissions[role]];

  const user: UserRecord = {
    id: `u-${crypto.randomUUID().slice(0, 8)}`,
    name,
    email,
    role,
    department,
    permissions,
    active: true,
    passwordHash: password ? hashPassword(password) : null,
    createdAt: new Date().toISOString(),
  };

  db.users.push(user);
  persistStore(db);

  const pub = sanitizeUser(user);
  broadcastUserEvent({ type: 'user:updated', user: pub }, pub.id);
  res.status(201).json({ user: pub });
});

app.patch(
  '/api/admin/users/:id',
  requireAuth,
  requirePermission('manage_users'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const nextRole = req.body?.role !== undefined ? req.body.role : target.role;
    if (!isValidRole(nextRole)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }

    const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : target.active;
    const roleChanged = nextRole !== target.role;

    let nextPermissions = target.permissions;
    if (Array.isArray(req.body?.permissions)) {
      nextPermissions = normalizePermissions(req.body.permissions);
    } else if (roleChanged) {
      nextPermissions = [...db.rolePermissions[nextRole]];
    }

    // Prevent locking out the last active administrator
    const isCurrentlyAdmin = target.active && target.permissions.includes('manage_users');
    const willBeAdmin = nextActive && nextPermissions.includes('manage_users');
    if (isCurrentlyAdmin && !willBeAdmin) {
      const otherAdmins = db.users.filter(
        (u) => u.id !== target.id && u.active && u.permissions.includes('manage_users'),
      );
      if (otherAdmins.length === 0) {
        res.status(400).json({ error: 'At least one active administrator with user-management access is required.' });
        return;
      }
    }

    if (typeof req.body?.name === 'string' && cleanString(req.body.name, 80).length >= 2) {
      target.name = cleanString(req.body.name, 80);
    }
    if (typeof req.body?.department === 'string' && cleanString(req.body.department, 80).length >= 1) {
      target.department = cleanString(req.body.department, 80);
    }
    target.role = nextRole;
    target.active = nextActive;
    target.permissions = nextPermissions;

    if (!target.active) {
      revokeSessionsForUser(target.id);
    }

    persistStore(db);
    const pub = sanitizeUser(target);
    broadcastUserEvent({ type: 'user:updated', user: pub }, pub.id);

    if (roleChanged) {
      pushNotification({
        kind: 'role',
        title: `Role updated for ${target.name}`,
        message: `${actor.name} updated ${target.name}'s role to ${target.role}.`,
        createdBy: actor.name,
        actorId: actor.id,
        targetRoles: ['admin'],
      });
    }

    res.json({ user: pub });
  },
);

app.patch('/api/admin/roles/:role', requireAuth, requirePermission('manage_users'), (req, res) => {
  const db = getStore();
  const role = req.params.role;
  if (!isValidRole(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  const perms = normalizePermissions(req.body?.permissions);
  if (role === 'admin' && !perms.includes('manage_users')) {
    perms.push('manage_users');
  }
  db.rolePermissions[role] = perms;

  if (req.body?.applyToExisting === true) {
    for (const user of db.users) {
      if (user.role === role) {
        user.permissions = [...perms];
        broadcastUserEvent({ type: 'user:updated', user: sanitizeUser(user) }, user.id);
      }
    }
  }

  persistStore(db);
  broadcastUserEvent({ type: 'roles:updated', rolePermissions: db.rolePermissions });
  res.json({ rolePermissions: db.rolePermissions });
});

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requirePermission('manage_users'),
  (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const actor = req.authUser!;
    if (req.params.id === actor.id) {
      res.status(400).json({ error: 'You cannot delete your own active account.' });
      return;
    }
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = db.users[idx];
    if (target.active && target.permissions.includes('manage_users')) {
      const otherAdmins = db.users.filter(
        (u) => u.id !== target.id && u.active && u.permissions.includes('manage_users'),
      );
      if (otherAdmins.length === 0) {
        res.status(400).json({ error: 'Cannot delete the last active administrator.' });
        return;
      }
    }
    db.users.splice(idx, 1);
    revokeSessionsForUser(target.id);
    persistStore(db);
    broadcastUserEvent({ type: 'user:deleted', userId: target.id }, target.id);
    res.json({ ok: true });
  },
);

// Return JSON for unknown /api routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RoomPulse server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RoomPulse server:', err);
  process.exit(1);
});
