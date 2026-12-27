import React from 'react';
import {
  Bell,
  Building2,
  CalendarClock,
  CheckSquare,
  LogOut,
  MoreHorizontal,
  Shield,
  SlidersHorizontal,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { hasPermission } from '../../shared/logic';
import { AppNotification, PublicUser, ROLE_LABELS } from '../../shared/types';
import { getInitials } from '../lib/format';
import { BrandLogo } from './BrandLogo';

export type NavTab =
  | 'grid'
  | 'schedule'
  | 'allocations'
  | 'bookings'
  | 'issues'
  | 'import'
  | 'admin';

export interface NavItem {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface AppShellProps {
  user: PublicUser;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  unreadCount: number;
  pendingBookingsCount: number;
  openIssuesCount: number;
  onOpenNotifications: () => void;
  onLogout: () => void;
  toasts: AppNotification[];
  onDismissToast: (id: string) => void;
  onClickToast: (notif: AppNotification) => void;
  children: React.ReactNode;
}

export function getVisibleNavItems(
  user: PublicUser,
  counts: { pendingBookings: number; openIssues: number },
): NavItem[] {
  const items: NavItem[] = [
    { id: 'grid', label: 'Live Floor Grid', shortLabel: 'Rooms', icon: Building2 },
  ];

  if (hasPermission(user, 'edit_schedule')) {
    items.push({ id: 'schedule', label: 'Teaching Schedule', shortLabel: 'Schedule', icon: CalendarClock });
  }
  if (hasPermission(user, 'manage_allocations')) {
    items.push({ id: 'allocations', label: 'Room Allocations', shortLabel: 'Allocate', icon: SlidersHorizontal });
  }
  if (hasPermission(user, 'request_bookings') || hasPermission(user, 'approve_bookings')) {
    items.push({
      id: 'bookings',
      label: hasPermission(user, 'approve_bookings') ? 'Approvals & Bookings' : 'Bookings',
      shortLabel: 'Bookings',
      icon: CheckSquare,
      badge: hasPermission(user, 'approve_bookings') ? counts.pendingBookings : undefined,
    });
  }
  if (hasPermission(user, 'report_issues') || hasPermission(user, 'resolve_issues')) {
    items.push({
      id: 'issues',
      label: 'Facility Health',
      shortLabel: 'Health',
      icon: Wrench,
      badge: counts.openIssues,
    });
  }
  if (hasPermission(user, 'import_timetable')) {
    items.push({ id: 'import', label: 'Timetable Import', shortLabel: 'Import', icon: Upload });
  }
  if (hasPermission(user, 'manage_users')) {
    items.push({ id: 'admin', label: 'Roles & Users', shortLabel: 'Admin', icon: Shield });
  }

  return items;
}

const TAB_TITLES: Record<NavTab, string> = {
  grid: 'Live Floor Grid',
  schedule: 'Teaching Schedule',
  allocations: 'Room Allocations',
  bookings: 'Bookings & Approvals',
  issues: 'Facility Health',
  import: 'Timetable Import',
  admin: 'Roles & Permissions',
};

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeTab,
  onSelectTab,
  unreadCount,
  pendingBookingsCount,
  openIssuesCount,
  onOpenNotifications,
  onLogout,
  toasts,
  onDismissToast,
  onClickToast,
  children,
}) => {
  const navItems = getVisibleNavItems(user, {
    pendingBookings: pendingBookingsCount,
    openIssues: openIssuesCount,
  });

  // Always keep mobile bottom bar between 2 and 5 evenly distributed items
  const hasOverflow = navItems.length > 5;
  const mobileTabs = hasOverflow ? navItems.slice(0, 4) : navItems;
  const mobileOverflowTabs = hasOverflow ? navItems.slice(4) : [];
  const [moreOpen, setMoreOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#0B2545] lg:flex">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-slate-200 lg:bg-white lg:sticky lg:top-0 lg:h-screen">
        <div>
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-slate-100">
            <BrandLogo size="md" />
            <div className="min-w-0">
              <span className="block font-display text-xl font-bold tracking-tight text-[#0B2545] leading-none whitespace-nowrap">
                RoomPulse
              </span>
              <span className="mt-0.5 block text-[10px] font-medium tracking-wide text-[#4A5B70] whitespace-nowrap">
                TSEC Live Campus
              </span>
            </div>
          </div>

          <nav className="px-3 py-4 space-y-1" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0B2545] text-white'
                      : 'text-[#33465C] hover:bg-[#F4F7FB] hover:text-[#0B2545]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isActive ? 'text-sky-300' : 'text-[#5C7088]'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`ml-2 text-xs font-mono tabular-nums font-semibold ${
                        isActive ? 'text-sky-200' : 'text-[#0077B6]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B2545] text-xs font-semibold text-white">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-[#0B2545]">{user.name}</div>
              <div className="truncate text-xs text-[#4A5B70]">{ROLE_LABELS[user.role]}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#33465C] transition-colors hover:bg-slate-50 hover:text-[#0B2545] whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar — 52px on mobile (with 60px bottom nav = 112px <= 15% of 844px), 60px on desktop */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:h-[60px] lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex items-center gap-2 shrink-0 lg:hidden">
              <BrandLogo size="sm" />
              <span className="font-display text-lg font-bold tracking-tight text-[#0B2545] whitespace-nowrap">
                RoomPulse
              </span>
            </span>
            <h1 className="hidden font-sans text-base font-semibold text-[#0B2545] truncate lg:block">
              {TAB_TITLES[activeTab]}
            </h1>
            {user.role === 'student' && !hasPermission(user, 'change_availability') && (
              <span className="hidden text-xs text-[#4A5B70] sm:inline whitespace-nowrap">
                · View-only access
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                unreadCount > 0
                  ? `Open notifications (${unreadCount} unread)`
                  : 'Open notifications'
              }
              className="relative flex h-10 min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0B2545] transition-colors hover:bg-[#F4F7FB] whitespace-nowrap"
            >
              <Bell className="h-4 w-4 text-[#33465C]" aria-hidden="true" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadCount > 0 && (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-md bg-[#0077B6] px-1 text-[11px] font-mono tabular-nums font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#33465C] hover:bg-[#F4F7FB] lg:hidden"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Live Toast Notifications */}
        {toasts.length > 0 && (
          <div
            className="pointer-events-none fixed right-4 top-16 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 lg:right-6 lg:top-[72px]"
            aria-live="polite"
          >
            {toasts.map((toast) => (
              <div
                key={toast.id}
                className="pointer-events-auto animate-toast-in flex items-start gap-3 rounded-lg border border-slate-200 bg-[#0B2545] p-3.5 text-white shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => onClickToast(toast)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="text-xs font-semibold text-sky-200">{toast.title}</div>
                  <div className="mt-0.5 text-xs leading-snug text-slate-100 line-clamp-2">
                    {toast.message}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissToast(toast.id)}
                  aria-label={`Dismiss notification ${toast.title}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Scrollable Workspace Body */}
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 pb-20 sm:px-6 lg:px-8 lg:py-6 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (60px height — thumb zone) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div
          className={`grid h-[60px] items-center ${
            hasOverflow
              ? 'grid-cols-5'
              : mobileTabs.length === 1
                ? 'grid-cols-2'
                : mobileTabs.length === 2
                  ? 'grid-cols-3'
                  : mobileTabs.length === 3
                    ? 'grid-cols-3'
                    : mobileTabs.length === 4
                      ? 'grid-cols-4'
                      : 'grid-cols-5'
          }`}
        >
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMoreOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  isActive ? 'text-[#0077B6]' : 'text-[#52657A]'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                <span className="text-[10px] font-medium leading-tight whitespace-nowrap truncate max-w-full">
                  {item.shortLabel}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute right-2 top-1.5 text-[10px] font-mono tabular-nums font-bold text-[#0077B6]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {mobileTabs.length <= 2 && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className="flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[#52657A]"
            >
              <Bell className="h-[19px] w-[19px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-tight whitespace-nowrap">
                Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </span>
            </button>
          )}

          {mobileOverflowTabs.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 ${
                mobileOverflowTabs.some((t) => t.id === activeTab)
                  ? 'text-[#0077B6]'
                  : 'text-[#52657A]'
              }`}
            >
              <MoreHorizontal className="h-[19px] w-[19px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-tight whitespace-nowrap">More</span>
            </button>
          )}
        </div>

        {moreOpen && mobileOverflowTabs.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg">
            <div className="grid grid-cols-2 gap-2">
              {mobileOverflowTabs.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMoreOpen(false);
                    }}
                    className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium whitespace-nowrap ${
                      isActive
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-white text-[#0B2545]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>
    </div>
  );
};
