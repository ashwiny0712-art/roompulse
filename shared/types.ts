export type UserRole = 'student' | 'committee' | 'faculty' | 'staff' | 'admin';

export type Permission =
  | 'view_availability'
  | 'change_availability'
  | 'edit_schedule'
  | 'manage_allocations'
  | 'request_bookings'
  | 'approve_bookings'
  | 'import_timetable'
  | 'report_issues'
  | 'resolve_issues'
  | 'manage_users';

export const ALL_PERMISSIONS: { key: Permission; label: string; description: string }[] = [
  { key: 'view_availability', label: 'View Live Grid', description: 'Browse floors, schedules, and open rooms' },
  { key: 'change_availability', label: 'Toggle Availability', description: 'Mark rooms free, occupied, or under maintenance' },
  { key: 'edit_schedule', label: 'Edit Teaching Schedule', description: 'Add, reschedule, move, or cancel lecture slots' },
  { key: 'manage_allocations', label: 'Manage Allocations', description: 'Reassign rooms and update room details on the go' },
  { key: 'request_bookings', label: 'Request Bookings', description: 'Submit club or event room booking requests' },
  { key: 'approve_bookings', label: 'Approve Bookings', description: 'Approve or reject pending booking requests' },
  { key: 'import_timetable', label: 'Import Timetables', description: 'Bulk upload CSV or text schedules' },
  { key: 'report_issues', label: 'Report Health Issues', description: 'Flag AC, projector, Wi-Fi, or power problems' },
  { key: 'resolve_issues', label: 'Resolve Health Issues', description: 'Triage and mark facility flags in progress or resolved' },
  { key: 'manage_users', label: 'Manage Users & Roles', description: 'Assign roles, permissions, and account access' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  committee: 'Club Committee',
  faculty: 'Faculty',
  staff: 'Lab & Facility Staff',
  admin: 'Administrator',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  student: 'View-only access to see whether classes and labs are available, occupied, or booked.',
  committee: 'Browse open rooms, submit booking requests, and flag facility issues.',
  faculty: 'Only role authorized to change class and lab availability, manage schedules, approve bookings, and import timetables.',
  staff: 'Reassign room sessions and resolve facility health issues. Availability changes are reserved for faculty.',
  admin: 'Manage user roles, permissions, and campus setup. Availability changes are reserved for faculty.',
};

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  student: ['view_availability'],
  committee: ['view_availability', 'request_bookings', 'report_issues'],
  faculty: [
    'view_availability',
    'change_availability',
    'edit_schedule',
    'request_bookings',
    'approve_bookings',
    'import_timetable',
    'report_issues',
    'resolve_issues',
  ],
  staff: [
    'view_availability',
    'manage_allocations',
    'request_bookings',
    'approve_bookings',
    'report_issues',
    'resolve_issues',
  ],
  admin: [
    'view_availability',
    'edit_schedule',
    'manage_allocations',
    'request_bookings',
    'approve_bookings',
    'import_timetable',
    'report_issues',
    'resolve_issues',
    'manage_users',
  ],
};

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export type RoomCategory =
  | 'classroom'
  | 'computer_lab'
  | 'ai_lab'
  | 'science_lab'
  | 'electronics_lab'
  | 'electrical_lab'
  | 'language_lab';

export const ROOM_CATEGORY_LABELS: Record<RoomCategory, string> = {
  classroom: 'Classroom',
  computer_lab: 'Computer Lab',
  ai_lab: 'Gen AI Lab',
  science_lab: 'Science Lab',
  electronics_lab: 'Electronics Lab',
  electrical_lab: 'Electrical Lab',
  language_lab: 'Language Lab',
};

export type ManualOverride = 'none' | 'free' | 'occupied' | 'maintenance';
export type ComputedRoomState = 'free' | 'occupied' | 'pending' | 'maintenance';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  permissions: Permission[];
  active: boolean;
  passwordHash: string | null;
  isDemo?: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  permissions: Permission[];
  active: boolean;
  isDemo?: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
  passwordSet?: boolean;
}

export interface RoomRecord {
  id: string;
  roomNumber: string;
  name: string;
  floor: 1 | 2 | 3 | 4;
  category: RoomCategory;
  capacity: number;
  amenities: string[];
  manualOverride: ManualOverride;
  overrideNote: string;
  overrideStartTime: string; // HH:MM (24h) or ''
  overrideUntil: string; // HH:MM (24h) or ''
  overrideBy: string;
  overrideUpdatedAt: string | null;
}

export type SlotStatus = 'scheduled' | 'cancelled' | 'rescheduled';

export interface TimetableSlot {
  id: string;
  roomId: string;
  dayOfWeek: DayOfWeek;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  subject: string;
  division: string;
  facultyId: string;
  facultyName: string;
  status: SlotStatus;
}

export type BookingStatus = 'pending' | 'approved' | 'rejected';

export interface BookingRequest {
  id: string;
  roomId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  purpose: string;
  organizer: string;
  requestedById: string;
  requestedByName: string;
  status: BookingStatus;
  approvedBy: string | null;
  decisionNote: string;
  createdAt: string;
}

export type IssueCategory = 'AC' | 'Projector' | 'Wi-Fi' | 'Power' | 'Seating' | 'Other';
export const ISSUE_CATEGORIES: IssueCategory[] = ['AC', 'Projector', 'Wi-Fi', 'Power', 'Seating', 'Other'];
export type IssueStatus = 'open' | 'in_progress' | 'resolved';

export interface EquipmentIssue {
  id: string;
  roomId: string;
  category: IssueCategory;
  description: string;
  status: IssueStatus;
  reportCount: number;
  reporters: string[];
  reportedById: string;
  reportedByName: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export type NotificationKind = 'availability' | 'schedule' | 'booking' | 'issue' | 'role' | 'import';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  roomId?: string;
  createdBy: string;
  createdAt: string;
  readBy: string[];
  targetRoles?: UserRole[];
}

export interface ComputedRoomAvailability {
  room: RoomRecord;
  state: ComputedRoomState;
  stateLabel: string;
  reason: string;
  activeSlot: TimetableSlot | null;
  activeBooking: BookingRequest | null;
  pendingBooking: BookingRequest | null;
  nextEvent: {
    label: string;
    startTime: string;
    endTime: string;
    kind: 'slot' | 'booking';
  } | null;
  openIssues: EquipmentIssue[];
}

export interface PublicSummary {
  totalRooms: number;
  freeRooms: number;
  occupiedRooms: number;
  pendingOrMaintenanceRooms: number;
  floors: number;
  openIssueClusters: number;
  activeDay: DayOfWeek;
  activeTime: string;
  isLiveNow: boolean;
}

export interface SetupStatus {
  adminConfigured: boolean;
  adminEnvLocked: boolean;
  demoLoginEnabled: boolean;
  suggestedAdminEmail: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface ParsedImportRow {
  lineNumber: number;
  rawRoom: string;
  roomId: string | null;
  roomLabel: string;
  dayOfWeek: DayOfWeek | null;
  startTime: string;
  endTime: string;
  subject: string;
  division: string;
  facultyName: string;
  valid: boolean;
  error: string | null;
  conflict: string | null;
}

export interface RoomFilterCriteria {
  floor: 'all' | 1 | 2 | 3 | 4;
  freeOnly: boolean;
  state: 'all' | ComputedRoomState;
  category: 'all' | RoomCategory;
  minCapacity: number;
  amenity: string;
  query: string;
  hideWithIssues: boolean;
}

export type ServerEvent =
  | { type: 'auth:ok'; userId: string }
  | { type: 'auth:error'; message: string }
  | { type: 'room:updated'; room: RoomRecord }
  | { type: 'schedule:changed'; slots: TimetableSlot[] }
  | { type: 'booking:updated'; booking: BookingRequest }
  | { type: 'issue:updated'; issue: EquipmentIssue }
  | { type: 'notification:new'; notification: AppNotification }
  | { type: 'user:updated'; user: PublicUser }
  | { type: 'user:deleted'; userId: string }
  | { type: 'roles:updated'; rolePermissions: Record<UserRole, Permission[]> }
  | { type: 'pong' };
