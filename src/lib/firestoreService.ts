import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  computeRoomStatus,
  detectBookingConflict,
  detectSlotConflict,
  findMatchingOpenIssue,
  formatTimeDisplay,
  getInitialCampusSlot,
  mergeIssueReport,
  parseTimetableInput,
} from '../../shared/logic';
import {
  AppNotification,
  BookingRequest,
  DayOfWeek,
  DEFAULT_ROLE_PERMISSIONS,
  EquipmentIssue,
  IssueCategory,
  IssueStatus,
  ManualOverride,
  NotificationKind,
  Permission,
  PublicUser,
  RoomRecord,
  SlotStatus,
  TimetableSlot,
  UserRole,
} from '../../shared/types';
import type { DirectoryEntry } from './api';
import {
  buildSeedBookings,
  buildSeedIssues,
  buildSeedNotifications,
  buildSeedRooms,
  buildSeedTimetableSlots,
} from './campusSeedData';
import { BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';

export interface LivePublicSummary {
  totalRooms: number;
  freeRooms: number;
  occupiedRooms: number;
  pendingOrMaintenanceRooms: number;
  floors: number;
  openIssueClusters: number;
  updatedAt: string;
}

export interface CampusMetaState {
  seeded: boolean;
  version: number;
  totalRooms: number;
  seededBy: string;
  seededAt: string;
}

const MAX_READ_IDS = 80;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function tsToIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return tsToIso(value);
}

function mapUserDoc(uid: string, data: Record<string, unknown>): PublicUser {
  const role = (data.role as UserRole) ?? 'student';
  const rawPerms = Array.isArray(data.permissions)
    ? (data.permissions as Permission[])
    : [...DEFAULT_ROLE_PERMISSIONS.student];
  return {
    id: uid,
    name: String(data.name ?? 'Campus Member'),
    email: String(data.email ?? ''),
    role,
    department: String(data.department ?? 'General'),
    permissions: normalizeRolePermissions(role, rawPerms),
    active: data.active !== false,
    createdAt: tsToIso(data.createdAt),
    lastLoginAt: tsToIsoOrNull(data.lastLoginAt),
    passwordSet: false,
  };
}

function mapRoomDoc(id: string, data: Record<string, unknown>): RoomRecord {
  return {
    id,
    roomNumber: String(data.roomNumber ?? id),
    name: String(data.name ?? id),
    floor: (Number(data.floor) || 1) as 1 | 2 | 3 | 4,
    category: (data.category as RoomRecord['category']) ?? 'classroom',
    capacity: Number(data.capacity) || 40,
    amenities: Array.isArray(data.amenities) ? data.amenities.map(String) : [],
    manualOverride: (data.manualOverride as ManualOverride) ?? 'none',
    overrideNote: String(data.overrideNote ?? ''),
    overrideStartTime: String(data.overrideStartTime ?? ''),
    overrideUntil: String(data.overrideUntil ?? ''),
    overrideBy: String(data.overrideBy ?? ''),
    overrideUpdatedAt: tsToIsoOrNull(data.overrideUpdatedAt),
  };
}

function mapSlotDoc(id: string, data: Record<string, unknown>): TimetableSlot {
  return {
    id,
    roomId: String(data.roomId ?? ''),
    dayOfWeek: (data.dayOfWeek as DayOfWeek) ?? 'Mon',
    startTime: String(data.startTime ?? '09:00'),
    endTime: String(data.endTime ?? '10:00'),
    subject: String(data.subject ?? ''),
    division: String(data.division ?? ''),
    facultyId: String(data.facultyId ?? ''),
    facultyName: String(data.facultyName ?? ''),
    status: (data.status as SlotStatus) ?? 'scheduled',
  };
}

function mapBookingDoc(id: string, data: Record<string, unknown>): BookingRequest {
  return {
    id,
    roomId: String(data.roomId ?? ''),
    date: String(data.date ?? ''),
    startTime: String(data.startTime ?? '09:00'),
    endTime: String(data.endTime ?? '10:00'),
    purpose: String(data.purpose ?? ''),
    organizer: String(data.organizer ?? ''),
    requestedById: String(data.requestedById ?? ''),
    requestedByName: String(data.requestedByName ?? ''),
    status: (data.status as BookingRequest['status']) ?? 'pending',
    approvedBy: typeof data.approvedBy === 'string' ? data.approvedBy : null,
    decisionNote: String(data.decisionNote ?? ''),
    createdAt: tsToIso(data.createdAt),
  };
}

function mapIssueDoc(id: string, data: Record<string, unknown>): EquipmentIssue {
  return {
    id,
    roomId: String(data.roomId ?? ''),
    category: (data.category as IssueCategory) ?? 'Other',
    description: String(data.description ?? ''),
    status: (data.status as IssueStatus) ?? 'open',
    reportCount: Number(data.reportCount) || 1,
    reporters: Array.isArray(data.reporters) ? data.reporters.map(String) : [],
    reportedById: String(data.reportedById ?? ''),
    reportedByName: String(data.reportedByName ?? ''),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
    resolvedAt: tsToIsoOrNull(data.resolvedAt),
  };
}

function mapNotificationDoc(id: string, data: Record<string, unknown>): AppNotification {
  return {
    id,
    kind: (data.kind as NotificationKind) ?? 'availability',
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    roomId: typeof data.roomId === 'string' && data.roomId.length > 0 ? data.roomId : undefined,
    createdBy: String(data.createdBy ?? ''),
    createdAt: tsToIso(data.createdAt),
    readBy: [],
    targetRoles: Array.isArray(data.targetRoles) ? (data.targetRoles as UserRole[]) : ['student'],
  };
}

function clampStr(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function normalizeRolePermissions(role: UserRole, permissions: Permission[]): Permission[] {
  const unique = Array.from(new Set<Permission>(['view_availability', ...permissions]));
  return role === 'faculty' ? unique : unique.filter((p) => p !== 'change_availability');
}

// ---------------------------------------------------------------------------
// Public Summary (readable on LoginScreen before authentication)
// ---------------------------------------------------------------------------
export async function fetchPublicSummary(): Promise<LivePublicSummary | null> {
  const path = 'publicSummary/live';
  try {
    const snap = await getDoc(doc(db, 'publicSummary', 'live'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      totalRooms: Number(d.totalRooms) || 0,
      freeRooms: Number(d.freeRooms) || 0,
      occupiedRooms: Number(d.occupiedRooms) || 0,
      pendingOrMaintenanceRooms: Number(d.pendingOrMaintenanceRooms) || 0,
      floors: Number(d.floors) || 4,
      openIssueClusters: Number(d.openIssueClusters) || 0,
      updatedAt: tsToIso(d.updatedAt),
    };
  } catch (error) {
    // Do not break login screen if summary doc hasn't been created yet
    console.warn('Could not load public summary:', path, error);
    return null;
  }
}

async function syncPublicSummary(
  rooms: RoomRecord[],
  slots: TimetableSlot[],
  bookings: BookingRequest[],
  issues: EquipmentIssue[],
): Promise<void> {
  try {
    const clock = getInitialCampusSlot();
    const computed = rooms.map((r) => computeRoomStatus(r, slots, bookings, issues, clock));
    const freeRooms = computed.filter((c) => c.state === 'free').length;
    const occupiedRooms = computed.filter((c) => c.state === 'occupied').length;
    const pendingOrMaintenanceRooms = computed.filter(
      (c) => c.state === 'pending' || c.state === 'maintenance',
    ).length;
    const openIssueClusters = issues.filter((i) => i.status !== 'resolved').length;
    await setDoc(doc(db, 'publicSummary', 'live'), {
      totalRooms: rooms.length,
      freeRooms,
      occupiedRooms,
      pendingOrMaintenanceRooms,
      floors: 4,
      openIssueClusters,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Public summary sync skipped:', error);
  }
}

// ---------------------------------------------------------------------------
// Authentication & Profile Bootstrap
// ---------------------------------------------------------------------------
export async function ensureOrLoadUserProfile(firebaseUser: FirebaseUser): Promise<PublicUser | null> {
  const uid = firebaseUser.uid;
  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const profile = mapUserDoc(uid, snap.data() as Record<string, unknown>);
      // Best-effort touch of lastLoginAt
      try {
        await updateDoc(doc(db, 'users', uid), { lastLoginAt: serverTimestamp() });
      } catch {
        // Non-blocking
      }
      return profile;
    }

    // Auto-bootstrap verified primary admin on very first Google Sign-In
    const email = (firebaseUser.email ?? '').toLowerCase();
    if (email === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified) {
      const adminName = clampStr(firebaseUser.displayName || 'Ashwin Yadav', 80);
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), {
        uid,
        name: adminName,
        email,
        role: 'admin',
        department: 'Campus Operations',
        permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
        active: true,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
      batch.set(doc(db, 'directory', uid), {
        uid,
        name: adminName,
        role: 'admin',
        department: 'Campus Operations',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        id: uid,
        name: adminName,
        email,
        role: 'admin',
        department: 'Campus Operations',
        permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        passwordSet: false,
      };
    }

    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function createSelfUserProfile(
  firebaseUser: FirebaseUser,
  input: { role: 'student' | 'faculty' | 'staff'; name: string; department: string },
): Promise<PublicUser> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email ?? '').toLowerCase();
  const safeName = clampStr(input.name || firebaseUser.displayName || 'Campus Member', 80);
  const defaultDept =
    input.role === 'student'
      ? 'SE Computer Engg'
      : input.role === 'faculty'
        ? 'Computer Engineering'
        : 'Labs & Facilities';
  const safeDept = clampStr(input.department || defaultDept, 80);
  const perms = [...DEFAULT_ROLE_PERMISSIONS[input.role]];

  const userPath = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), {
      uid,
      name: safeName,
      email,
      role: input.role,
      department: safeDept,
      permissions: perms,
      active: true,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });
    batch.set(doc(db, 'directory', uid), {
      uid,
      name: safeName,
      role: input.role,
      department: safeDept,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: uid,
      name: safeName,
      email,
      role: input.role,
      department: safeDept,
      permissions: perms,
      active: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
      passwordSet: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }
}

// ---------------------------------------------------------------------------
// Real-time Subscriptions (bounded queries + error callbacks)
// ---------------------------------------------------------------------------
export function subscribeUserProfile(
  uid: string,
  onData: (user: PublicUser | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapUserDoc(uid, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeNotificationReadState(
  uid: string,
  onData: (readIds: string[]) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid, 'meta', 'notifications'),
    (snap) => {
      if (!snap.exists()) {
        onData([]);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData(Array.isArray(d.readIds) ? d.readIds.map(String) : []);
    },
    (error) => {
      console.warn('Notification read state listener error:', error);
    },
  );
}

export function subscribeCampusMeta(onData: (meta: CampusMetaState | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'meta', 'campus'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData({
        seeded: d.seeded === true,
        version: Number(d.version) || 1,
        totalRooms: Number(d.totalRooms) || 0,
        seededBy: String(d.seededBy ?? ''),
        seededAt: tsToIso(d.seededAt),
      });
    },
    (error) => {
      console.warn('Campus meta listener error:', error);
    },
  );
}

export function subscribeRooms(onData: (rooms: RoomRecord[]) => void): Unsubscribe {
  const path = 'rooms';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapRoomDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => a.floor - b.floor || a.roomNumber.localeCompare(b.roomNumber));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeTimetableSlots(onData: (slots: TimetableSlot[]) => void): Unsubscribe {
  const path = 'timetableSlots';
  const q = query(collection(db, path), limit(400));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapSlotDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeBookings(onData: (bookings: BookingRequest[]) => void): Unsubscribe {
  const path = 'bookingRequests';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapBookingDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeIssues(onData: (issues: EquipmentIssue[]) => void): Unsubscribe {
  const path = 'equipmentIssues';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapIssueDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeDirectory(onData: (entries: DirectoryEntry[]) => void): Unsubscribe {
  const path = 'directory';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          name: String(data.name ?? ''),
          role: (data.role as UserRole) ?? 'student',
          department: String(data.department ?? ''),
        };
      });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      onData(entries);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeNotifications(
  user: PublicUser,
  onData: (notifications: AppNotification[]) => void,
): Unsubscribe {
  const path = 'notifications';
  // Query-enforced: non-admins filter by targetRoles array-contains user.role
  // Sort newest-first in JS so no composite Firestore index is required.
  const q =
    user.role === 'admin'
      ? query(collection(db, path), limit(80))
      : query(collection(db, path), where('targetRoles', 'array-contains', user.role), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeAllUsers(onData: (users: PublicUser[]) => void): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeRoleTemplates(
  onData: (templates: Record<UserRole, Permission[]>) => void,
): Unsubscribe {
  const path = 'roleTemplates';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      if (snap.empty) return;
      const merged: Record<UserRole, Permission[]> = {
        student: [...DEFAULT_ROLE_PERMISSIONS.student],
        committee: [...DEFAULT_ROLE_PERMISSIONS.committee],
        faculty: [...DEFAULT_ROLE_PERMISSIONS.faculty],
        staff: [...DEFAULT_ROLE_PERMISSIONS.staff],
        admin: [...DEFAULT_ROLE_PERMISSIONS.admin],
      };
      for (const d of snap.docs) {
        const role = d.id as UserRole;
        const perms = d.data().permissions;
        if (role in merged && Array.isArray(perms)) {
          merged[role] = normalizeRolePermissions(role, perms as Permission[]);
        }
      }
      onData(merged);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

// ---------------------------------------------------------------------------
// One-Time Explicit Admin Seed (Guarded by /meta/campus)
// ---------------------------------------------------------------------------
const RULE_SAFE_BATCH_SIZE = 10; // Stays safely under Firestore's 20 get()/exists() calls per writeBatch limit

export async function seedCampusData(adminUser: PublicUser): Promise<void> {
  const metaRef = doc(db, 'meta', 'campus');
  let stepPath = 'meta/campus';
  try {
    const existing = await getDoc(metaRef);
    if (existing.exists() && existing.data().seeded === true) {
      return;
    }

    const rooms = buildSeedRooms();
    const slots = buildSeedTimetableSlots();
    const bookings = buildSeedBookings(adminUser.id);
    const issues = buildSeedIssues(adminUser.id);
    const notifications = buildSeedNotifications();

    // Step 1: Role templates (5 docs, 0 exists() checks)
    stepPath = 'roleTemplates';
    const existingRolesSnap = await getDocs(query(collection(db, 'roleTemplates'), limit(10)));
    const existingRoleIds = new Set(existingRolesSnap.docs.map((d) => d.id));
    const rolesToWrite = (Object.keys(DEFAULT_ROLE_PERMISSIONS) as UserRole[]).filter(
      (role) => !existingRoleIds.has(role),
    );
    if (rolesToWrite.length > 0) {
      const roleBatch = writeBatch(db);
      for (const role of rolesToWrite) {
        roleBatch.set(doc(db, 'roleTemplates', role), {
          role,
          permissions: [...DEFAULT_ROLE_PERMISSIONS[role]],
          updatedAt: serverTimestamp(),
        });
      }
      await roleBatch.commit();
    }

    // Step 2: All 37 campus rooms (must commit before slots so exists(rooms/{id}) passes)
    stepPath = 'rooms';
    const existingRoomsSnap = await getDocs(query(collection(db, 'rooms'), limit(100)));
    const existingRoomIds = new Set(existingRoomsSnap.docs.map((d) => d.id));
    const roomsToWrite = rooms.filter((r) => !existingRoomIds.has(r.id));
    if (roomsToWrite.length > 0) {
      const roomBatch = writeBatch(db);
      for (const room of roomsToWrite) {
        roomBatch.set(doc(db, 'rooms', room.id), {
          ...room,
          overrideUpdatedAt: room.overrideUpdatedAt ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
      }
      await roomBatch.commit();
    }

    // Step 3: Timetable slots in batches of 10 (each slot create runs exists(rooms/{roomId}),
    // and Firestore enforces a hard limit of 20 get()/exists() calls per writeBatch).
    stepPath = 'timetableSlots';
    const existingSlotsSnap = await getDocs(query(collection(db, 'timetableSlots'), limit(400)));
    const existingSlotIds = new Set(existingSlotsSnap.docs.map((d) => d.id));
    const slotsToWrite = slots.filter((s) => !existingSlotIds.has(s.id));

    const slotChunks: TimetableSlot[][] = [];
    for (let i = 0; i < slotsToWrite.length; i += RULE_SAFE_BATCH_SIZE) {
      slotChunks.push(slotsToWrite.slice(i, i + RULE_SAFE_BATCH_SIZE));
    }
    for (let i = 0; i < slotChunks.length; i += 4) {
      const wave = slotChunks.slice(i, i + 4);
      await Promise.all(
        wave.map(async (chunk) => {
          const slotBatch = writeBatch(db);
          for (const s of chunk) {
            slotBatch.set(doc(db, 'timetableSlots', s.id), {
              ...s,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await slotBatch.commit();
        }),
      );
    }

    // Step 4: Bookings & issues (<= 9 exists() calls total)
    stepPath = 'bookingRequests';
    const existingBookingsSnap = await getDocs(query(collection(db, 'bookingRequests'), limit(50)));
    const existingBookingIds = new Set(existingBookingsSnap.docs.map((d) => d.id));
    const bookingsToWrite = bookings.filter((b) => !existingBookingIds.has(b.id));
    if (bookingsToWrite.length > 0) {
      const bkBatch = writeBatch(db);
      for (const bk of bookingsToWrite) {
        bkBatch.set(doc(db, 'bookingRequests', bk.id), {
          ...bk,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await bkBatch.commit();
    }

    stepPath = 'equipmentIssues';
    const existingIssuesSnap = await getDocs(query(collection(db, 'equipmentIssues'), limit(50)));
    const existingIssueIds = new Set(existingIssuesSnap.docs.map((d) => d.id));
    const issuesToWrite = issues.filter((iss) => !existingIssueIds.has(iss.id));
    if (issuesToWrite.length > 0) {
      const issBatch = writeBatch(db);
      for (const iss of issuesToWrite) {
        issBatch.set(doc(db, 'equipmentIssues', iss.id), {
          ...iss,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          resolvedAt: iss.resolvedAt ? serverTimestamp() : null,
        });
      }
      await issBatch.commit();
    }

    // Step 5: Initial notifications (skip any already written because update is disallowed)
    stepPath = 'notifications';
    const existingNotifsSnap = await getDocs(query(collection(db, 'notifications'), limit(50)));
    const existingNotifIds = new Set(existingNotifsSnap.docs.map((d) => d.id));
    const notifsToWrite = notifications.filter((n) => !existingNotifIds.has(n.id));
    if (notifsToWrite.length > 0) {
      const notifBatch = writeBatch(db);
      for (const n of notifsToWrite) {
        notifBatch.set(doc(db, 'notifications', n.id), {
          id: n.id,
          kind: n.kind,
          title: n.title,
          message: n.message,
          roomId: n.roomId,
          createdBy: n.createdBy,
          createdById: adminUser.id,
          targetRoles: n.targetRoles,
          createdAt: serverTimestamp(),
        });
      }
      await notifBatch.commit();
    }

    // Step 6: Public summary + sentinel meta document
    stepPath = 'meta/campus';
    const finalBatch = writeBatch(db);
    const clock = getInitialCampusSlot();
    const computed = rooms.map((r) => computeRoomStatus(r, slots, bookings, issues, clock));
    finalBatch.set(doc(db, 'publicSummary', 'live'), {
      totalRooms: rooms.length,
      freeRooms: computed.filter((c) => c.state === 'free').length,
      occupiedRooms: computed.filter((c) => c.state === 'occupied').length,
      pendingOrMaintenanceRooms: computed.filter(
        (c) => c.state === 'pending' || c.state === 'maintenance',
      ).length,
      floors: 4,
      openIssueClusters: issues.filter((i) => i.status !== 'resolved').length,
      updatedAt: serverTimestamp(),
    });

    finalBatch.set(metaRef, {
      seeded: true,
      version: 1,
      totalRooms: rooms.length,
      seededBy: adminUser.id,
      seededAt: serverTimestamp(),
    });

    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, stepPath);
  }
}

// ---------------------------------------------------------------------------
// Notification Emitter Helper
// ---------------------------------------------------------------------------
async function createNotificationDoc(
  actor: PublicUser,
  input: {
    kind: NotificationKind;
    title: string;
    message: string;
    roomId?: string;
    targetRoles: UserRole[];
  },
): Promise<void> {
  const id = makeId('notif');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      kind: input.kind,
      title: clampStr(input.title, 120),
      message: clampStr(input.message, 400),
      roomId: clampStr(input.roomId ?? '', 64),
      createdBy: clampStr(actor.name, 80),
      createdById: actor.id,
      targetRoles: input.targetRoles,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Room Availability Updates (Emits student-only notification)
// ---------------------------------------------------------------------------
export async function updateRoomAvailabilityInFirestore(
  room: RoomRecord,
  actor: PublicUser,
  input: {
    manualOverride: ManualOverride;
    overrideNote: string;
    overrideStartTime: string;
    overrideUntil: string;
  },
  context: {
    rooms: RoomRecord[];
    slots: TimetableSlot[];
    bookings: BookingRequest[];
    issues: EquipmentIssue[];
  },
): Promise<void> {
  if (actor.role !== 'faculty' || !actor.permissions.includes('change_availability')) {
    throw new Error('Only faculty can change class and lab availability.');
  }
  const path = `rooms/${room.id}`;
  const note = clampStr(input.overrideNote, 180);
  const startTime = input.overrideStartTime.trim();
  const until = input.overrideUntil.trim();
  const overrideBy = input.manualOverride === 'none' ? '' : clampStr(actor.name, 80);

  try {
    await updateDoc(doc(db, 'rooms', room.id), {
      manualOverride: input.manualOverride,
      overrideNote: note,
      overrideStartTime: startTime,
      overrideUntil: until,
      overrideBy,
      overrideUpdatedAt: input.manualOverride === 'none' ? null : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const stateLabel =
      input.manualOverride === 'free'
        ? 'Available'
        : input.manualOverride === 'occupied'
          ? 'Occupied'
          : input.manualOverride === 'maintenance'
            ? 'Maintenance'
            : 'back to timetable';

    const windowLabel =
      startTime && until
        ? ` (${formatTimeDisplay(startTime)}–${formatTimeDisplay(until)})`
        : until
          ? ` (until ${formatTimeDisplay(until)})`
          : startTime
            ? ` (from ${formatTimeDisplay(startTime)})`
            : '';

    const detailSuffix = note ? ` — ${note}` : '';

    // Strictly target students only per RoomPulse workflow
    await createNotificationDoc(actor, {
      kind: 'availability',
      title: `${room.name} marked ${stateLabel}`,
      message: `${actor.name} updated ${room.name}${windowLabel}${detailSuffix}.`,
      roomId: room.id,
      targetRoles: ['student'],
    });

    const updatedRooms = context.rooms.map((r) =>
      r.id === room.id
        ? {
            ...r,
            manualOverride: input.manualOverride,
            overrideNote: note,
            overrideStartTime: startTime,
            overrideUntil: until,
            overrideBy,
          }
        : r,
    );
    await syncPublicSummary(updatedRooms, context.slots, context.bookings, context.issues);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Timetable Slot CRUD + CSV Import (All emit student-only notifications)
// ---------------------------------------------------------------------------
export async function createTimetableSlotInFirestore(
  actor: PublicUser,
  input: {
    roomId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    subject: string;
    division: string;
    facultyId?: string;
    facultyName?: string;
  },
  existingSlots: TimetableSlot[],
  rooms: RoomRecord[],
): Promise<void> {
  if (input.endTime <= input.startTime) {
    throw new Error('End time must be after start time.');
  }
  const conflict = detectSlotConflict(
    {
      roomId: input.roomId,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
    },
    existingSlots,
  );
  if (conflict) {
    throw new Error(
      `Conflict: ${conflict.subject} (${conflict.division}) is already in that room from ${conflict.startTime}–${conflict.endTime}.`,
    );
  }

  const id = makeId('slot');
  const path = `timetableSlots/${id}`;
  const roomName = rooms.find((r) => r.id === input.roomId)?.name ?? input.roomId;

  try {
    await setDoc(doc(db, 'timetableSlots', id), {
      id,
      roomId: input.roomId,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      subject: clampStr(input.subject, 100),
      division: clampStr(input.division, 40),
      facultyId: input.facultyId || actor.id,
      facultyName: clampStr(input.facultyName || actor.name, 80),
      status: 'scheduled',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotificationDoc(actor, {
      kind: 'schedule',
      title: `New class in ${roomName}`,
      message: `${input.subject} (${input.division}) scheduled on ${input.dayOfWeek} ${formatTimeDisplay(input.startTime)}–${formatTimeDisplay(input.endTime)}.`,
      roomId: input.roomId,
      targetRoles: ['student'],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTimetableSlotInFirestore(
  actor: PublicUser,
  slotId: string,
  input: Partial<{
    roomId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    subject: string;
    division: string;
    status: SlotStatus;
  }>,
  existingSlots: TimetableSlot[],
  rooms: RoomRecord[],
): Promise<void> {
  const current = existingSlots.find((s) => s.id === slotId);
  if (!current) throw new Error('Schedule slot not found.');

  const nextRoomId = input.roomId ?? current.roomId;
  const nextDay = input.dayOfWeek ?? current.dayOfWeek;
  const nextStart = input.startTime ?? current.startTime;
  const nextEnd = input.endTime ?? current.endTime;
  const nextStatus = input.status ?? current.status;

  if (nextEnd <= nextStart) {
    throw new Error('End time must be after start time.');
  }

  if (nextStatus !== 'cancelled') {
    const conflict = detectSlotConflict(
      {
        id: slotId,
        roomId: nextRoomId,
        dayOfWeek: nextDay,
        startTime: nextStart,
        endTime: nextEnd,
      },
      existingSlots,
    );
    if (conflict) {
      throw new Error(
        `Conflict: ${conflict.subject} (${conflict.division}) already uses that room from ${conflict.startTime}–${conflict.endTime}.`,
      );
    }
  }

  const path = `timetableSlots/${slotId}`;
  const roomName = rooms.find((r) => r.id === nextRoomId)?.name ?? nextRoomId;
  try {
    await updateDoc(doc(db, 'timetableSlots', slotId), {
      roomId: nextRoomId,
      dayOfWeek: nextDay,
      startTime: nextStart,
      endTime: nextEnd,
      subject: clampStr(input.subject ?? current.subject, 100),
      division: clampStr(input.division ?? current.division, 40),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    await createNotificationDoc(actor, {
      kind: 'schedule',
      title:
        nextStatus === 'cancelled'
          ? `${current.subject} cancelled`
          : `Schedule updated · ${roomName}`,
      message:
        nextStatus === 'cancelled'
          ? `${actor.name} cancelled ${current.subject} (${current.division}) on ${nextDay} ${formatTimeDisplay(nextStart)}.`
          : `${actor.name} updated ${input.subject ?? current.subject} to ${roomName} on ${nextDay} ${formatTimeDisplay(nextStart)}–${formatTimeDisplay(nextEnd)}.`,
      roomId: nextRoomId,
      targetRoles: ['student'],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTimetableSlotInFirestore(
  actor: PublicUser,
  slotId: string,
  existingSlots: TimetableSlot[],
  rooms: RoomRecord[],
): Promise<void> {
  const current = existingSlots.find((s) => s.id === slotId);
  const path = `timetableSlots/${slotId}`;
  try {
    await deleteDoc(doc(db, 'timetableSlots', slotId));
    if (current) {
      const roomName = rooms.find((r) => r.id === current.roomId)?.name ?? current.roomId;
      await createNotificationDoc(actor, {
        kind: 'schedule',
        title: `Removed class from ${roomName}`,
        message: `${actor.name} removed ${current.subject} (${current.division}) on ${current.dayOfWeek} ${formatTimeDisplay(current.startTime)}.`,
        roomId: current.roomId,
        targetRoles: ['student'],
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importTimetableInFirestore(
  actor: PublicUser,
  rawText: string,
  rooms: RoomRecord[],
  existingSlots: TimetableSlot[],
): Promise<{ importedCount: number; skippedCount: number }> {
  const rows = parseTimetableInput(rawText, rooms, existingSlots);
  const validRows = rows.filter((r) => r.valid && !r.conflict && r.roomId && r.dayOfWeek);
  const skippedCount = rows.length - validRows.length;

  if (validRows.length === 0) {
    return { importedCount: 0, skippedCount };
  }

  try {
    // Chunk by 10 to stay safely under Firestore's 20 get()/exists() calls per writeBatch limit
    for (let i = 0; i < validRows.length; i += RULE_SAFE_BATCH_SIZE) {
      const chunk = validRows.slice(i, i + RULE_SAFE_BATCH_SIZE);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const id = makeId('slot');
        batch.set(doc(db, 'timetableSlots', id), {
          id,
          roomId: row.roomId!,
          dayOfWeek: row.dayOfWeek!,
          startTime: row.startTime,
          endTime: row.endTime,
          subject: clampStr(row.subject, 100),
          division: clampStr(row.division || 'General', 40),
          facultyId: actor.id,
          facultyName: clampStr(row.facultyName || actor.name, 80),
          status: 'scheduled',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await createNotificationDoc(actor, {
      kind: 'import',
      title: `Imported ${validRows.length} schedule slots`,
      message: `${actor.name} updated the live campus timetable (${validRows.length} added, ${skippedCount} skipped).`,
      roomId: validRows[0].roomId ?? '',
      targetRoles: ['student'],
    });

    return { importedCount: validRows.length, skippedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'timetableSlots');
  }
}

// ---------------------------------------------------------------------------
// Booking Requests & Approvals
// ---------------------------------------------------------------------------
export async function createBookingInFirestore(
  actor: PublicUser,
  input: {
    roomId: string;
    date: string;
    startTime: string;
    endTime: string;
    purpose: string;
    organizer: string;
  },
  context: {
    rooms: RoomRecord[];
    slots: TimetableSlot[];
    bookings: BookingRequest[];
  },
): Promise<void> {
  if (input.endTime <= input.startTime) {
    throw new Error('End time must be after start time.');
  }
  const conflict = detectBookingConflict(input, context.slots, context.bookings);
  if (conflict) {
    throw new Error(conflict.summary);
  }

  const id = makeId('bk');
  const path = `bookingRequests/${id}`;
  const roomName = context.rooms.find((r) => r.id === input.roomId)?.name ?? input.roomId;

  try {
    await setDoc(doc(db, 'bookingRequests', id), {
      id,
      roomId: input.roomId,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      purpose: clampStr(input.purpose, 140),
      organizer: clampStr(input.organizer, 80),
      requestedById: actor.id,
      requestedByName: clampStr(actor.name, 80),
      status: 'pending',
      approvedBy: null,
      decisionNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotificationDoc(actor, {
      kind: 'booking',
      title: `Pending booking · ${roomName}`,
      message: `${input.organizer} requested ${roomName} on ${input.date} (${formatTimeDisplay(input.startTime)}–${formatTimeDisplay(input.endTime)}) for ${input.purpose}.`,
      roomId: input.roomId,
      targetRoles: ['faculty', 'staff', 'admin'],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function decideBookingInFirestore(
  actor: PublicUser,
  booking: BookingRequest,
  decision: 'approved' | 'rejected',
  decisionNote: string,
  context: {
    rooms: RoomRecord[];
    slots: TimetableSlot[];
    bookings: BookingRequest[];
  },
): Promise<void> {
  if (decision === 'approved') {
    const conflict = detectBookingConflict(
      {
        id: booking.id,
        roomId: booking.roomId,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
      },
      context.slots,
      context.bookings,
    );
    if (conflict) {
      throw new Error(conflict.summary);
    }
  }

  const path = `bookingRequests/${booking.id}`;
  const roomName = context.rooms.find((r) => r.id === booking.roomId)?.name ?? booking.roomId;

  try {
    await updateDoc(doc(db, 'bookingRequests', booking.id), {
      status: decision,
      approvedBy: clampStr(actor.name, 80),
      decisionNote: clampStr(decisionNote, 200),
      updatedAt: serverTimestamp(),
    });

    await createNotificationDoc(actor, {
      kind: 'booking',
      title: `Booking ${decision} · ${roomName}`,
      message: `${actor.name} ${decision} ${booking.organizer}'s request for ${roomName} on ${booking.date} (${formatTimeDisplay(booking.startTime)}–${formatTimeDisplay(booking.endTime)}).`,
      roomId: booking.roomId,
      targetRoles: ['committee', 'faculty', 'staff', 'admin'],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Facility Health & Auto-Triage Clustering
// ---------------------------------------------------------------------------
export async function reportIssueInFirestore(
  actor: PublicUser,
  input: {
    roomId: string;
    category: IssueCategory;
    description: string;
  },
  existingIssues: EquipmentIssue[],
  rooms: RoomRecord[],
): Promise<{ merged: boolean }> {
  const roomName = rooms.find((r) => r.id === input.roomId)?.name ?? input.roomId;
  const match = findMatchingOpenIssue(existingIssues, input.roomId, input.category);

  if (match) {
    const merged = mergeIssueReport(match, actor.name, input.description, new Date().toISOString());
    const path = `equipmentIssues/${match.id}`;
    const safeReporters = merged.reporters.slice(0, 25);
    const safeDesc = clampStr(merged.description, 600);
    const nextCount = match.reportCount + 1;
    try {
      await updateDoc(doc(db, 'equipmentIssues', match.id), {
        description: safeDesc,
        reportCount: nextCount,
        reporters: safeReporters,
        updatedAt: serverTimestamp(),
      });

      await createNotificationDoc(actor, {
        kind: 'issue',
        title: `${nextCount} merged ${input.category} reports · ${roomName}`,
        message: `Auto-triage grouped ${actor.name}'s report into the active ${input.category} ticket for ${roomName}.`,
        roomId: input.roomId,
        targetRoles: ['faculty', 'staff', 'admin'],
      });
      return { merged: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const id = makeId('iss');
  const path = `equipmentIssues/${id}`;
  try {
    await setDoc(doc(db, 'equipmentIssues', id), {
      id,
      roomId: input.roomId,
      category: input.category,
      description: clampStr(input.description, 600),
      status: 'open',
      reportCount: 1,
      reporters: [clampStr(actor.name, 80)],
      reportedById: actor.id,
      reportedByName: clampStr(actor.name, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      resolvedAt: null,
    });

    await createNotificationDoc(actor, {
      kind: 'issue',
      title: `New ${input.category} issue · ${roomName}`,
      message: `${actor.name} flagged ${input.category} in ${roomName}: ${clampStr(input.description, 160)}`,
      roomId: input.roomId,
      targetRoles: ['faculty', 'staff', 'admin'],
    });
    return { merged: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateIssueStatusInFirestore(
  actor: PublicUser,
  issue: EquipmentIssue,
  status: IssueStatus,
  context: {
    rooms: RoomRecord[];
    slots: TimetableSlot[];
    bookings: BookingRequest[];
    issues: EquipmentIssue[];
  },
): Promise<void> {
  const path = `equipmentIssues/${issue.id}`;
  const roomName = context.rooms.find((r) => r.id === issue.roomId)?.name ?? issue.roomId;
  try {
    await updateDoc(doc(db, 'equipmentIssues', issue.id), {
      status,
      updatedAt: serverTimestamp(),
      resolvedAt: status === 'resolved' ? serverTimestamp() : null,
    });

    await createNotificationDoc(actor, {
      kind: 'issue',
      title: `${issue.category} issue ${status.replace('_', ' ')} · ${roomName}`,
      message: `${actor.name} moved the ${issue.category} ticket in ${roomName} to ${status.replace('_', ' ')}.`,
      roomId: issue.roomId,
      targetRoles: ['faculty', 'staff', 'admin'],
    });

    const nextIssues = context.issues.map((i) => (i.id === issue.id ? { ...i, status } : i));
    await syncPublicSummary(context.rooms, context.slots, context.bookings, nextIssues);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Per-User Notification Read State (/users/{uid}/meta/notifications)
// ---------------------------------------------------------------------------
export async function markNotificationReadInFirestore(
  uid: string,
  notifId: string,
  currentReadIds: string[],
): Promise<void> {
  if (currentReadIds.includes(notifId)) return;
  const next = [notifId, ...currentReadIds].slice(0, MAX_READ_IDS);
  const path = `users/${uid}/meta/notifications`;
  try {
    await setDoc(doc(db, 'users', uid, 'meta', 'notifications'), {
      readIds: next,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markAllNotificationsReadInFirestore(
  uid: string,
  allIds: string[],
): Promise<void> {
  const next = Array.from(new Set(allIds)).slice(0, MAX_READ_IDS);
  const path = `users/${uid}/meta/notifications`;
  try {
    await setDoc(doc(db, 'users', uid, 'meta', 'notifications'), {
      readIds: next,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin RBAC Management
// ---------------------------------------------------------------------------
export async function adminUpdateUserInFirestore(
  targetUser: PublicUser,
  input: {
    name?: string;
    department?: string;
    role?: UserRole;
    active?: boolean;
    permissions?: Permission[];
  },
  roleTemplates: Record<UserRole, Permission[]>,
): Promise<void> {
  const path = `users/${targetUser.id}`;
  const nextRole = input.role ?? targetUser.role;
  const nextName = clampStr(input.name ?? targetUser.name, 80);
  const nextDept = clampStr(input.department ?? targetUser.department, 80);
  const nextActive = input.active ?? targetUser.active;

  let nextPerms: Permission[];
  if (input.permissions) {
    nextPerms = normalizeRolePermissions(nextRole, input.permissions);
  } else if (input.role && input.role !== targetUser.role) {
    nextPerms = normalizeRolePermissions(
      nextRole,
      roleTemplates[input.role] ?? DEFAULT_ROLE_PERMISSIONS[input.role],
    );
  } else {
    nextPerms = normalizeRolePermissions(nextRole, targetUser.permissions);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.id), {
      name: nextName,
      department: nextDept,
      role: nextRole,
      active: nextActive,
      permissions: nextPerms,
    });
    batch.set(doc(db, 'directory', targetUser.id), {
      uid: targetUser.id,
      name: nextName,
      role: nextRole,
      department: nextDept,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserInFirestore(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', targetUid));
    batch.delete(doc(db, 'directory', targetUid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateRoleTemplateInFirestore(
  role: UserRole,
  permissions: Permission[],
  users: PublicUser[],
  applyToExisting: boolean,
): Promise<void> {
  const safePerms = normalizeRolePermissions(role, permissions);
  if (role === 'admin' && !safePerms.includes('manage_users')) {
    safePerms.push('manage_users');
  }
  const path = `roleTemplates/${role}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'roleTemplates', role), {
      role,
      permissions: safePerms,
      updatedAt: serverTimestamp(),
    });
    if (applyToExisting) {
      for (const u of users) {
        if (u.role === role) {
          batch.update(doc(db, 'users', u.id), { permissions: safePerms });
        }
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
