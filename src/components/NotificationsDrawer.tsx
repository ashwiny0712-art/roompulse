import React, { useEffect } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import { AppNotification } from '../../shared/types';
import { formatRelativeTime } from '../lib/format';

interface NotificationsDrawerProps {
  open: boolean;
  readIds: string[];
  userRole: string;
  notifications: AppNotification[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenRoom?: (roomId: string) => void;
}

const KIND_LABELS: Record<AppNotification['kind'], string> = {
  availability: 'Availability',
  schedule: 'Schedule',
  booking: 'Booking',
  issue: 'Facility Health',
  role: 'Access',
  import: 'Timetable',
};

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  readIds,
  userRole,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenRoom,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !readIds.includes(n.id)).length;
  const scopeLabel =
    userRole === 'student'
      ? 'Live class, room & lab updates'
      : 'Operational booking & facility alerts';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#0B2545]/40 lg:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet-up lg:animate-drawer-in flex max-h-[86vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl lg:max-h-screen lg:w-[420px] lg:rounded-none">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="notif-drawer-title" className="font-display text-lg font-bold text-[#0B2545]">
              {userRole === 'student' ? 'Live Campus Updates' : 'Operational Alerts'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4A5B70]">
              {scopeLabel} · {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-[#0077B6] hover:bg-[#F4F7FB] whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-[#33465C]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Bell className="h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm text-[#4A5B70]">No updates yet.</p>
            </div>
          ) : (
            notifications.map((n) => {
              const unread = !readIds.includes(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (unread) onMarkRead(n.id);
                    if (n.roomId && onOpenRoom) {
                      onOpenRoom(n.roomId);
                      onClose();
                    }
                  }}
                  className={`block w-full px-5 py-3.5 text-left transition-colors hover:bg-[#F4F7FB] ${
                    unread ? 'bg-[#F0F7FC]/80' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#0077B6]">{KIND_LABELS[n.kind]}</span>
                    <span className="font-mono tabular-nums text-[#4A5B70]">
                      {formatRelativeTime(n.createdAt)}
                      {unread ? ' · New' : ''}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#0B2545]">{n.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#4A5B70]">{n.message}</p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
