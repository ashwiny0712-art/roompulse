import type {
  AppNotification,
  AuthResponse,
  BookingRequest,
  DayOfWeek,
  EquipmentIssue,
  IssueCategory,
  IssueStatus,
  ManualOverride,
  ParsedImportRow,
  Permission,
  PublicSummary,
  PublicUser,
  RoomRecord,
  ServerEvent,
  SetupStatus,
  SlotStatus,
  TimetableSlot,
  UserRole,
} from '../../shared/types';

export interface DirectoryEntry {
  id: string;
  name: string;
  role: UserRole;
  department: string;
}

export interface BootstrapPayload {
  user: PublicUser;
  rooms: RoomRecord[];
  timetableSlots: TimetableSlot[];
  bookingRequests: BookingRequest[];
  equipmentIssues: EquipmentIssue[];
  notifications: AppNotification[];
  directory: DirectoryEntry[];
  users?: PublicUser[];
  rolePermissions?: Record<UserRole, Permission[]>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  getPublicSummary: () => request<PublicSummary>('/api/public/summary'),
  getSetupStatus: () => request<SetupStatus>('/api/auth/setup-status'),
  claimAdmin: (body: { name?: string; email: string; password: string }) =>
    request<AuthResponse>('/api/auth/claim-admin', { method: 'POST', body }),
  login: (body: { email: string; password: string; portal?: 'student' | 'admin' }) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body }),
  register: (body: {
    name: string;
    email: string;
    department: string;
    password: string;
    role?: 'student' | 'faculty' | 'staff';
  }) => request<AuthResponse>('/api/auth/register', { method: 'POST', body }),
  demoSession: (role: 'student' | 'committee' | 'faculty' | 'staff') =>
    request<AuthResponse>('/api/auth/demo-session', { method: 'POST', body: { role } }),
  logout: (token: string) => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', token }),

  bootstrap: (token: string) => request<BootstrapPayload>('/api/bootstrap', { token }),

  updateRoomAvailability: (
    token: string,
    roomId: string,
    body: {
      manualOverride: ManualOverride;
      overrideNote?: string;
      overrideStartTime?: string;
      overrideUntil?: string;
    },
  ) =>
    request<{ room: RoomRecord }>(`/api/rooms/${encodeURIComponent(roomId)}/availability`, {
      method: 'PATCH',
      token,
      body,
    }),

  updateRoomDetails: (
    token: string,
    roomId: string,
    body: { name?: string; capacity?: number; amenities?: string[] },
  ) =>
    request<{ room: RoomRecord }>(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      token,
      body,
    }),

  createSlot: (
    token: string,
    body: {
      roomId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      subject: string;
      division: string;
      facultyId?: string;
    },
  ) => request<{ slot: TimetableSlot }>('/api/timetable', { method: 'POST', token, body }),

  updateSlot: (
    token: string,
    slotId: string,
    body: {
      roomId?: string;
      dayOfWeek?: DayOfWeek;
      startTime?: string;
      endTime?: string;
      subject?: string;
      division?: string;
      status?: SlotStatus;
    },
  ) =>
    request<{ slot: TimetableSlot }>(`/api/timetable/${encodeURIComponent(slotId)}`, {
      method: 'PATCH',
      token,
      body,
    }),

  deleteSlot: (token: string, slotId: string) =>
    request<{ ok: boolean }>(`/api/timetable/${encodeURIComponent(slotId)}`, {
      method: 'DELETE',
      token,
    }),

  importTimetable: (token: string, body: { rawText: string; commit: boolean }) =>
    request<{
      rows: ParsedImportRow[];
      validCount?: number;
      invalidCount?: number;
      importedCount?: number;
      skippedCount?: number;
    }>('/api/import', { method: 'POST', token, body }),

  createBooking: (
    token: string,
    body: {
      roomId: string;
      date: string;
      startTime: string;
      endTime: string;
      purpose: string;
      organizer: string;
      autoApprove?: boolean;
    },
  ) => request<{ booking: BookingRequest }>('/api/bookings', { method: 'POST', token, body }),

  decideBooking: (
    token: string,
    bookingId: string,
    body: { decision: 'approved' | 'rejected'; decisionNote?: string },
  ) =>
    request<{ booking: BookingRequest }>(`/api/bookings/${encodeURIComponent(bookingId)}/decision`, {
      method: 'PATCH',
      token,
      body,
    }),

  reportIssue: (
    token: string,
    body: { roomId: string; category: IssueCategory; description: string },
  ) =>
    request<{ issue: EquipmentIssue; merged: boolean }>('/api/issues', {
      method: 'POST',
      token,
      body,
    }),

  updateIssueStatus: (token: string, issueId: string, status: IssueStatus) =>
    request<{ issue: EquipmentIssue }>(`/api/issues/${encodeURIComponent(issueId)}`, {
      method: 'PATCH',
      token,
      body: { status },
    }),

  markNotificationRead: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      token,
    }),

  markAllNotificationsRead: (token: string) =>
    request<{ ok: boolean }>('/api/notifications/read-all', { method: 'PATCH', token }),

  getAdminUsers: (token: string) =>
    request<{ users: PublicUser[]; rolePermissions: Record<UserRole, Permission[]> }>(
      '/api/admin/users',
      { token },
    ),

  createUser: (
    token: string,
    body: {
      name: string;
      email: string;
      department: string;
      role: UserRole;
      password?: string;
      permissions?: Permission[];
    },
  ) => request<{ user: PublicUser }>('/api/admin/users', { method: 'POST', token, body }),

  updateUser: (
    token: string,
    userId: string,
    body: {
      name?: string;
      department?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: Permission[];
    },
  ) =>
    request<{ user: PublicUser }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      token,
      body,
    }),

  deleteUser: (token: string, userId: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      token,
    }),

  updateRoleTemplate: (
    token: string,
    role: UserRole,
    body: { permissions: Permission[]; applyToExisting?: boolean },
  ) =>
    request<{ rolePermissions: Record<UserRole, Permission[]> }>(
      `/api/admin/roles/${encodeURIComponent(role)}`,
      { method: 'PATCH', token, body },
    ),
};

export function connectRealtime(
  token: string,
  handlers: {
    onEvent: (event: ServerEvent) => void;
    onReconnect?: () => void;
    onAuthError?: () => void;
  },
): () => void {
  let closedByClient = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let attempt = 0;
  let hasConnectedOnce = false;

  const cleanupTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const openSocket = () => {
    if (closedByClient) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      socket?.send(JSON.stringify({ type: 'auth', token }));
      pingTimer = window.setInterval(() => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25_000);
    };

    socket.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as ServerEvent;
        if (parsed.type === 'auth:ok') {
          const reconnected = hasConnectedOnce;
          hasConnectedOnce = true;
          attempt = 0;
          if (reconnected) handlers.onReconnect?.();
          return;
        }
        if (parsed.type === 'auth:error') {
          closedByClient = true;
          handlers.onAuthError?.();
          return;
        }
        if (parsed.type === 'pong') return;
        handlers.onEvent(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onclose = () => {
      cleanupTimers();
      if (!closedByClient) {
        scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect
    };
  };

  const scheduleReconnect = () => {
    attempt += 1;
    const delay = Math.min(12_000, 1000 * Math.pow(1.6, attempt));
    reconnectTimer = window.setTimeout(openSocket, delay);
  };

  openSocket();

  return () => {
    closedByClient = true;
    cleanupTimers();
    if (socket && socket.readyState <= WebSocket.OPEN) {
      socket.close();
    }
    socket = null;
  };
}
