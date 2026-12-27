import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { Building2, Loader2, LogOut, Sparkles } from 'lucide-react';
import { getInitialCampusSlot, hasPermission } from '../shared/logic';
import {
  AppNotification,
  BookingRequest,
  DayOfWeek,
  DEFAULT_ROLE_PERMISSIONS,
  EquipmentIssue,
  Permission,
  PublicUser,
  RoomRecord,
  TimetableSlot,
  UserRole,
} from '../shared/types';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AppShell, getVisibleNavItems, NavTab } from './components/AppShell';
import { BookingsView } from './components/BookingsView';
import { BrandLogo } from './components/BrandLogo';
import { CompleteProfileScreen } from './components/CompleteProfileScreen';
import { FacilityHealthView } from './components/FacilityHealthView';
import { FacultyScheduleView } from './components/FacultyScheduleView';
import { FloorGridView } from './components/FloorGridView';
import { LoginScreen, type SignInPortal } from './components/LoginScreen';
import { LogoutConfirmDialog } from './components/LogoutConfirmDialog';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { RoomDetailSheet } from './components/RoomDetailSheet';
import { StaffAllocationView } from './components/StaffAllocationView';
import { TimetableImportView } from './components/TimetableImportView';
import type { DirectoryEntry } from './lib/api';
import { auth, formatUserFacingError } from './lib/firebase';
import {
  adminDeleteUserInFirestore,
  adminUpdateRoleTemplateInFirestore,
  adminUpdateUserInFirestore,
  CampusMetaState,
  createBookingInFirestore,
  createSelfUserProfile,
  createTimetableSlotInFirestore,
  decideBookingInFirestore,
  deleteTimetableSlotInFirestore,
  ensureOrLoadUserProfile,
  importTimetableInFirestore,
  markAllNotificationsReadInFirestore,
  markNotificationReadInFirestore,
  reportIssueInFirestore,
  seedCampusData,
  subscribeAllUsers,
  subscribeBookings,
  subscribeCampusMeta,
  subscribeDirectory,
  subscribeIssues,
  subscribeNotificationReadState,
  subscribeNotifications,
  subscribeRoleTemplates,
  subscribeRooms,
  subscribeTimetableSlots,
  subscribeUserProfile,
  updateIssueStatusInFirestore,
  updateRoomAvailabilityInFirestore,
  updateTimetableSlotInFirestore,
} from './lib/firestoreService';

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [preferredPortal, setPreferredPortal] = useState<SignInPortal>('student');
  const pendingRegistrationRoleRef = useRef<SignInPortal | null>(null);

  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [issues, setIssues] = useState<EquipmentIssue[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [rolePermissions, setRolePermissions] = useState<Record<UserRole, Permission[]>>(
    DEFAULT_ROLE_PERMISSIONS,
  );
  const [campusMeta, setCampusMeta] = useState<CampusMetaState | null>(null);
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  const initialClock = useMemo(() => getInitialCampusSlot(), []);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(initialClock.day);
  const [selectedTime, setSelectedTime] = useState<string>(initialClock.time);

  const [activeTab, setActiveTab] = useState<NavTab>('grid');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const toastTimers = useRef<Map<string, number>>(new Map());
  const notifHydratedRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (notif: AppNotification) => {
      setToasts((prev) => {
        if (prev.some((t) => t.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, 3);
      });
      const existing = toastTimers.current.get(notif.id);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => dismissToast(notif.id), 4500);
      toastTimers.current.set(notif.id, timer);
    },
    [dismissToast],
  );

  const resetWorkspaceState = useCallback(() => {
    setRooms([]);
    setSlots([]);
    setBookings([]);
    setIssues([]);
    setNotifications([]);
    setReadIds([]);
    setDirectory([]);
    setUsers([]);
    setCampusMeta(null);
    setMetaLoaded(false);
    setSelectedRoomId(null);
    setNotifOpen(false);
    setToasts([]);
    notifHydratedRef.current = false;
    seenNotifIdsRef.current.clear();
  }, []);

  // Resolve Firebase Auth state & load/bootstrap Firestore user profile
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setAuthError(null);

      if (!fbUser) {
        pendingRegistrationRoleRef.current = null;
        setFirebaseUser(null);
        setUser(null);
        setNeedsProfile(false);
        resetWorkspaceState();
        setAuthReady(true);
        return;
      }

      setAuthReady(false);
      setFirebaseUser(fbUser);
      try {
        const profile = await ensureOrLoadUserProfile(fbUser);
        if (!active) return;
        if (profile) {
          pendingRegistrationRoleRef.current = null;
          setUser(profile);
          setNeedsProfile(false);
          setActiveTab('grid');
        } else if (pendingRegistrationRoleRef.current) {
          const regRole = pendingRegistrationRoleRef.current;
          pendingRegistrationRoleRef.current = null;
          const localPart = (fbUser.email ?? '').split('@')[0] ?? '';
          const derivedName =
            localPart
              .split(/[._-]+/)
              .filter(Boolean)
              .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
              .join(' ')
              .slice(0, 80) || 'Campus Member';
          const created = await createSelfUserProfile(fbUser, {
            role: regRole === 'admin' ? 'faculty' : 'student',
            name: fbUser.displayName || derivedName,
            department: '',
          });
          if (!active) return;
          setUser(created);
          setNeedsProfile(false);
          setActiveTab('grid');
        } else {
          setUser(null);
          setNeedsProfile(true);
        }
      } catch (err) {
        if (!active) return;
        setAuthError(formatUserFacingError(err, 'Unable to load your account profile.'));
        setUser(null);
        setNeedsProfile(false);
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [resetWorkspaceState]);

  const handleLogout = useCallback(async () => {
    setLogoutConfirmOpen(false);
    resetWorkspaceState();
    setUser(null);
    setNeedsProfile(false);
    try {
      await signOut(auth);
    } catch {
      // Auth listener clears state
    }
  }, [resetWorkspaceState]);

  // Real-time Firestore listeners (strictly gated on authReady && active user)
  const activeUid = user?.id ?? null;
  const activeRole = user?.role ?? null;
  const isUserActive = user?.active ?? false;
  const canManageUsers = Boolean(user && hasPermission(user, 'manage_users'));

  useEffect(() => {
    if (!authReady || !firebaseUser || !activeUid || !isUserActive || !activeRole) return;

    notifHydratedRef.current = false;
    seenNotifIdsRef.current.clear();

    const unsubs = [
      subscribeUserProfile(
        activeUid,
        (updated) => {
          if (!updated) {
            handleLogout();
            return;
          }
          setUser(updated);
        },
        (err) => {
          console.warn('User profile listener closed:', err);
        },
      ),
      subscribeNotificationReadState(activeUid, setReadIds),
      subscribeCampusMeta((meta) => {
        setCampusMeta(meta);
        setMetaLoaded(true);
      }),
      subscribeRooms(setRooms),
      subscribeTimetableSlots(setSlots),
      subscribeBookings(setBookings),
      subscribeIssues(setIssues),
      subscribeDirectory(setDirectory),
      subscribeRoleTemplates(setRolePermissions),
    ];

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, firebaseUser, activeUid, isUserActive, activeRole, handleLogout]);

  // Role-targeted real-time notifications listener (query-enforced by firestore.rules)
  useEffect(() => {
    if (!authReady || !firebaseUser || !user || !user.active) return;

    const unsub = subscribeNotifications(user, (list) => {
      if (!notifHydratedRef.current) {
        // Hydrate without toast-spamming historical alerts on first load
        seenNotifIdsRef.current = new Set(list.map((n) => n.id));
        notifHydratedRef.current = true;
      } else {
        for (const n of list) {
          if (!seenNotifIdsRef.current.has(n.id)) {
            seenNotifIdsRef.current.add(n.id);
            pushToast(n);
          }
        }
      }
      setNotifications(list);
    });

    return () => unsub();
  }, [authReady, firebaseUser, user?.id, user?.role, user?.active, pushToast]);

  // Admin-only full user directory listener
  useEffect(() => {
    if (!authReady || !firebaseUser || !user?.active || !canManageUsers) {
      setUsers([]);
      return;
    }
    const unsub = subscribeAllUsers(setUsers);
    return () => unsub();
  }, [authReady, firebaseUser, user?.active, canManageUsers]);

  // Keep activeTab valid if permissions change dynamically
  useEffect(() => {
    if (!user) return;
    const allowed = getVisibleNavItems(user, { pendingBookings: 0, openIssues: 0 }).map((i) => i.id);
    if (!allowed.includes(activeTab)) {
      setActiveTab('grid');
    }
  }, [user, activeTab]);

  // Scroll reset on tab change or sign-in
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [activeTab, user?.id]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.includes(n.id)).length,
    [notifications, readIds],
  );

  const pendingBookingsCount = useMemo(
    () => bookings.filter((b) => b.status === 'pending').length,
    [bookings],
  );

  const openIssuesCount = useMemo(
    () => issues.filter((i) => i.status !== 'resolved').length,
    [issues],
  );

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

  const handleSeedCampus = async () => {
    if (!user) return;
    setSeeding(true);
    setSeedError(null);
    try {
      await seedCampusData(user);
    } catch (err) {
      setSeedError(formatUserFacingError(err, 'Unable to initialize campus rooms.'));
    } finally {
      setSeeding(false);
    }
  };

  // Loading state while checking Google Auth session
  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F9FC] px-6 text-center">
        <BrandLogo size="lg" />
        <Loader2 className="mt-4 h-6 w-6 animate-spin text-[#0077B6]" aria-hidden="true" />
        <p className="mt-2.5 text-sm font-medium text-[#0B2545]">Connecting to RoomPulse...</p>
      </div>
    );
  }

  // Signed out
  if (!firebaseUser) {
    return (
      <LoginScreen
        preferredPortal={preferredPortal}
        onSelectPortal={setPreferredPortal}
        onBeforeRegister={(role) => {
          pendingRegistrationRoleRef.current = role;
        }}
        externalError={authError}
      />
    );
  }

  // First-time Google sign-in profile setup (Student / Faculty / Staff)
  if (needsProfile || !user) {
    return (
      <CompleteProfileScreen
        firebaseUser={firebaseUser}
        defaultRole={preferredPortal === 'admin' ? 'faculty' : 'student'}
        onProfileCreated={(profile) => {
          setUser(profile);
          setNeedsProfile(false);
          setActiveTab('grid');
        }}
        onSignOut={handleLogout}
      />
    );
  }

  // Suspended account safeguard
  if (!user.active) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="font-display text-2xl font-bold text-[#0B2545]">Account suspended</h1>
          <p className="mt-2 text-sm text-[#4A5B70]">
            Your RoomPulse access ({user.email}) is currently suspended. Contact the campus
            administrator to restore access.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white hover:bg-[#133661]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    );
  }

  const showCampusSetupBanner = metaLoaded && !campusMeta?.seeded && rooms.length === 0;
  const canEditAvailability =
    user.role === 'faculty' && hasPermission(user, 'change_availability');

  return (
    <AppShell
      user={user}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      unreadCount={unreadCount}
      pendingBookingsCount={pendingBookingsCount}
      openIssuesCount={openIssuesCount}
      onOpenNotifications={() => setNotifOpen(true)}
      onLogout={() => setLogoutConfirmOpen(true)}
      toasts={toasts}
      onDismissToast={dismissToast}
      onClickToast={(notif) => {
        dismissToast(notif.id);
        if (notif.roomId) {
          setActiveTab('grid');
          setSelectedRoomId(notif.roomId);
        } else {
          setNotifOpen(true);
        }
      }}
    >
      {showCampusSetupBanner ? (
        <div className="mx-auto my-8 max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F0F7FC] text-[#0077B6]">
            {user.role === 'admin' ? (
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Building2 className="h-6 w-6" aria-hidden="true" />
            )}
          </span>
          <h2 className="mt-4 font-display text-2xl font-bold text-[#0B2545]">
            {user.role === 'admin'
              ? 'Initialize TSEC Campus Directory'
              : 'Waiting for campus setup'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#4A5B70]">
            {user.role === 'admin'
              ? 'Populate Cloud Firestore once with all 37 classrooms and labs across Floors 1–4, the recurring weekly timetable, sample bookings, and facility tickets.'
              : 'The campus administrator has not initialized the live room directory yet. Once ready, all classrooms and labs will appear here automatically.'}
          </p>
          {seedError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800"
            >
              {seedError}
            </div>
          )}
          {user.role === 'admin' && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCampus}
              className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-6 text-sm font-medium text-white transition-colors hover:bg-[#133661] disabled:opacity-60"
            >
              {seeding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Initializing 37 rooms &amp; schedule...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Initialize TSEC Campus</span>
                </>
              )}
            </button>
          )}
        </div>
      ) : !metaLoaded && rooms.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="h-[124px] rounded-xl border border-slate-200 bg-white"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : (
        <>
          {activeTab === 'grid' && (
            <FloorGridView
              rooms={rooms}
              slots={slots}
              bookings={bookings}
              issues={issues}
              selectedDay={selectedDay}
              selectedTime={selectedTime}
              onChangeDayTime={(d, t) => {
                setSelectedDay(d);
                setSelectedTime(t);
              }}
              onSelectRoom={(id) => setSelectedRoomId(id)}
              canEditAvailability={canEditAvailability}
              isStudent={user.role === 'student'}
            />
          )}

          {activeTab === 'schedule' && hasPermission(user, 'edit_schedule') && (
            <FacultyScheduleView
              user={user}
              rooms={rooms}
              slots={slots}
              directory={directory}
              initialDay={selectedDay}
              onCreateSlot={async (input) => {
                await createTimetableSlotInFirestore(user, input, slots, rooms);
              }}
              onUpdateSlot={async (slotId, input) => {
                await updateTimetableSlotInFirestore(user, slotId, input, slots, rooms);
              }}
              onDeleteSlot={async (slotId) => {
                await deleteTimetableSlotInFirestore(user, slotId, slots, rooms);
              }}
            />
          )}

          {activeTab === 'allocations' && hasPermission(user, 'manage_allocations') && (
            <StaffAllocationView
              rooms={rooms}
              slots={slots}
              bookings={bookings}
              issues={issues}
              selectedDay={selectedDay}
              selectedTime={selectedTime}
              canEditAvailability={canEditAvailability}
              onUpdateAvailability={async (roomId, manualOverride, details) => {
                if (user.role !== 'faculty' || !hasPermission(user, 'change_availability')) {
                  throw new Error('Only faculty can change class and lab availability.');
                }
                const room = rooms.find((r) => r.id === roomId);
                if (!room) return;
                await updateRoomAvailabilityInFirestore(
                  room,
                  user,
                  {
                    manualOverride,
                    overrideNote: details.note,
                    overrideStartTime: details.startTime,
                    overrideUntil: details.until,
                  },
                  { rooms, slots, bookings, issues },
                );
              }}
              onReassignSlot={async (slotId, newRoomId) => {
                await updateTimetableSlotInFirestore(
                  user,
                  slotId,
                  { roomId: newRoomId, status: 'rescheduled' },
                  slots,
                  rooms,
                );
              }}
              onSelectRoom={(id) => setSelectedRoomId(id)}
            />
          )}

          {activeTab === 'bookings' &&
            (hasPermission(user, 'request_bookings') ||
              hasPermission(user, 'approve_bookings')) && (
              <BookingsView
                user={user}
                rooms={rooms}
                bookings={bookings}
                onCreateBooking={async (input) => {
                  await createBookingInFirestore(user, input, { rooms, slots, bookings });
                }}
                onDecideBooking={async (bookingId, decision, decisionNote) => {
                  const booking = bookings.find((b) => b.id === bookingId);
                  if (!booking) return;
                  await decideBookingInFirestore(user, booking, decision, decisionNote, {
                    rooms,
                    slots,
                    bookings,
                  });
                }}
              />
            )}

          {activeTab === 'issues' &&
            (hasPermission(user, 'report_issues') || hasPermission(user, 'resolve_issues')) && (
              <FacilityHealthView
                user={user}
                rooms={rooms}
                issues={issues}
                onReportIssue={async (input) => {
                  return reportIssueInFirestore(user, input, issues, rooms);
                }}
                onUpdateIssueStatus={async (issueId, status) => {
                  const issue = issues.find((i) => i.id === issueId);
                  if (!issue) return;
                  await updateIssueStatusInFirestore(user, issue, status, {
                    rooms,
                    slots,
                    bookings,
                    issues,
                  });
                }}
              />
            )}

          {activeTab === 'import' && hasPermission(user, 'import_timetable') && (
            <TimetableImportView
              rooms={rooms}
              slots={slots}
              onCommitImport={async (rawText) => {
                return importTimetableInFirestore(user, rawText, rooms, slots);
              }}
            />
          )}

          {activeTab === 'admin' && hasPermission(user, 'manage_users') && (
            <AdminDashboardView
              currentUser={user}
              users={users}
              rolePermissions={rolePermissions}
              onUpdateUser={async (userId, input) => {
                const target = users.find((u) => u.id === userId);
                if (!target) return;
                await adminUpdateUserInFirestore(target, input, rolePermissions);
              }}
              onDeleteUser={async (userId) => {
                await adminDeleteUserInFirestore(userId);
              }}
              onUpdateRoleTemplate={async (role, permissions, applyToExisting) => {
                await adminUpdateRoleTemplateInFirestore(
                  role,
                  permissions,
                  users,
                  applyToExisting,
                );
              }}
            />
          )}
        </>
      )}

      <RoomDetailSheet
        room={selectedRoom}
        user={user}
        slots={slots}
        bookings={bookings}
        issues={issues}
        selectedDay={selectedDay}
        selectedTime={selectedTime}
        onClose={() => setSelectedRoomId(null)}
        onUpdateAvailability={async (roomId, manualOverride, details) => {
          if (user.role !== 'faculty' || !hasPermission(user, 'change_availability')) {
            throw new Error('Only faculty can change class and lab availability.');
          }
          const room = rooms.find((r) => r.id === roomId);
          if (!room) return;
          await updateRoomAvailabilityInFirestore(
            room,
            user,
            {
              manualOverride,
              overrideNote: details.note,
              overrideStartTime: details.startTime,
              overrideUntil: details.until,
            },
            { rooms, slots, bookings, issues },
          );
        }}
        onRequestBooking={async (input) => {
          await createBookingInFirestore(user, input, { rooms, slots, bookings });
        }}
        onReportIssue={async (input) => {
          return reportIssueInFirestore(user, input, issues, rooms);
        }}
      />

      <NotificationsDrawer
        open={notifOpen}
        readIds={readIds}
        userRole={user.role}
        notifications={notifications}
        onClose={() => setNotifOpen(false)}
        onMarkRead={(id) => {
          setReadIds((prev) => (prev.includes(id) ? prev : [id, ...prev]));
          markNotificationReadInFirestore(user.id, id, readIds).catch(() => {});
        }}
        onMarkAllRead={() => {
          const allIds = notifications.map((n) => n.id);
          setReadIds(allIds);
          markAllNotificationsReadInFirestore(user.id, allIds).catch(() => {});
        }}
        onOpenRoom={(roomId) => {
          setActiveTab('grid');
          setSelectedRoomId(roomId);
        }}
      />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        user={user}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </AppShell>
  );
}

export default App;
