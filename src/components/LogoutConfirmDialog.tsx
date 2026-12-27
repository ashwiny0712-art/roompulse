import React, { useEffect } from 'react';
import { LogOut, X } from 'lucide-react';
import { PublicUser, ROLE_LABELS } from '../../shared/types';
import { BrandLogo } from './BrandLogo';

interface LogoutConfirmDialogProps {
  open: boolean;
  user: PublicUser;
  onCancel: () => void;
  onConfirm: () => void;
}

export const LogoutConfirmDialog: React.FC<LogoutConfirmDialogProps> = ({
  open,
  user,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/45 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-confirm-title"
      aria-describedby="logout-confirm-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="animate-sheet-up w-full max-w-sm rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="md" />
            <div className="min-w-0">
              <h2
                id="logout-confirm-title"
                className="font-display text-lg font-bold text-[#0B2545]"
              >
                Confirm log out
              </h2>
              <p className="truncate text-xs text-[#4A5B70]">
                {user.name} · {ROLE_LABELS[user.role]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[#33465C] hover:bg-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p id="logout-confirm-desc" className="mt-4 text-sm leading-relaxed text-[#4A5B70]">
          Are you sure you want to log out of RoomPulse? You will return to the sign-in screen to
          continue as a student, faculty, staff, or administrator.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-[#33465C] transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white transition-colors hover:bg-[#133661] whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Yes, log out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
