import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  Clock,
  Eye,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  computeRoomStatus,
  formatTimeDisplay,
  getCurrentCampusClock,
  getNextDateForDay,
  getTodayIsoDate,
  hasPermission,
  parseTimeToMinutes,
} from '../../shared/logic';
import {
  BookingRequest,
  DayOfWeek,
  EquipmentIssue,
  ISSUE_CATEGORIES,
  IssueCategory,
  ManualOverride,
  PublicUser,
  ROOM_CATEGORY_LABELS,
  RoomRecord,
  TimetableSlot,
} from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';
import { getFloorLabel, getRoomFullTitle, getStatusStyles } from '../lib/format';

interface RoomDetailSheetProps {
  room: RoomRecord | null;
  user: PublicUser;
  slots: TimetableSlot[];
  bookings: BookingRequest[];
  issues: EquipmentIssue[];
  selectedDay: DayOfWeek;
  selectedTime: string;
  onClose: () => void;
  onUpdateAvailability: (
    roomId: string,
    override: ManualOverride,
    details: { note: string; startTime: string; until: string },
  ) => Promise<void>;
  onRequestBooking: (input: {
    roomId: string;
    date: string;
    startTime: string;
    endTime: string;
    purpose: string;
    organizer: string;
  }) => Promise<void>;
  onReportIssue: (input: {
    roomId: string;
    category: IssueCategory;
    description: string;
  }) => Promise<{ merged: boolean }>;
}

const OVERRIDE_OPTIONS: Array<{ value: ManualOverride; label: string; hint: string }> = [
  { value: 'free', label: 'Available', hint: 'Open immediately' },
  { value: 'occupied', label: 'Occupied', hint: 'In use right now' },
  { value: 'maintenance', label: 'Maintenance', hint: 'Temporarily closed' },
  { value: 'none', label: 'Auto', hint: 'Follow timetable' },
];

export const RoomDetailSheet: React.FC<RoomDetailSheetProps> = ({
  room,
  user,
  slots,
  bookings,
  issues,
  selectedDay,
  selectedTime,
  onClose,
  onUpdateAvailability,
  onRequestBooking,
  onReportIssue,
}) => {
  const [draftOverride, setDraftOverride] = useState<ManualOverride>('none');
  const [overrideNote, setOverrideNote] = useState('');
  const [overrideStartTime, setOverrideStartTime] = useState('');
  const [overrideUntil, setOverrideUntil] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);
  const [overrideFeedback, setOverrideFeedback] = useState<string | null>(null);

  const [activeSubForm, setActiveSubForm] = useState<'none' | 'booking' | 'issue'>('none');
  const [bkDate, setBkDate] = useState('');
  const [bkStart, setBkStart] = useState('15:00');
  const [bkEnd, setBkEnd] = useState('16:00');
  const [bkPurpose, setBkPurpose] = useState('');
  const [bkOrganizer, setBkOrganizer] = useState('');

  const [issCategory, setIssCategory] = useState<IssueCategory>('AC');
  const [issDesc, setIssDesc] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const selectedDate = useMemo(() => {
    const todayClock = getCurrentCampusClock();
    return selectedDay === todayClock.day ? getTodayIsoDate() : getNextDateForDay(selectedDay);
  }, [selectedDay]);

  useEffect(() => {
    if (!room) return;
    setDraftOverride(room.manualOverride);
    setOverrideNote(room.overrideNote || '');
    setOverrideStartTime(room.overrideStartTime || selectedTime);
    setOverrideUntil(room.overrideUntil || '');
    setOverrideFeedback(null);
    setActiveSubForm('none');
    setFormError(null);
    setFormSuccess(null);
    setBkDate(selectedDate);
    setBkOrganizer(user.department || user.name);
    setBkPurpose('');
    setIssDesc('');
  }, [room?.id, selectedDate, selectedTime, user.department, user.name]);

  useEffect(() => {
    if (!room) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room, onClose]);

  if (!room) return null;

  const computed = computeRoomStatus(room, slots, bookings, issues, {
    day: selectedDay,
    time: selectedTime,
    date: selectedDate,
  });
  const style = getStatusStyles(computed.state);

  const canEdit =
    user.role === 'faculty' && hasPermission(user, 'change_availability');
  const canBook =
    hasPermission(user, 'request_bookings') || hasPermission(user, 'approve_bookings');
  const canReport =
    hasPermission(user, 'report_issues') || hasPermission(user, 'resolve_issues');

  const daySlots = slots
    .filter((s) => s.roomId === room.id && s.dayOfWeek === selectedDay)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const dayBookings = bookings
    .filter((b) => b.roomId === room.id && b.date === selectedDate && b.status !== 'rejected')
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const handleSetOverride = async (next: ManualOverride) => {
    if (next !== 'none' && overrideStartTime && overrideUntil && overrideUntil <= overrideStartTime) {
      setFormError('End time must be after start time.');
      return;
    }
    setSavingOverride(true);
    setOverrideFeedback(null);
    setFormError(null);
    try {
      await onUpdateAvailability(room.id, next, {
        note: next === 'none' ? '' : overrideNote.trim(),
        startTime: next === 'none' ? '' : overrideStartTime,
        until: next === 'none' ? '' : overrideUntil,
      });
      if (next === 'none') {
        setOverrideNote('');
        setOverrideStartTime(selectedTime);
        setOverrideUntil('');
      }
      setDraftOverride(next);
      setOverrideFeedback(
        next === 'none'
          ? 'Returned to automatic timetable schedule. Students have been notified live.'
          : `Saved as ${next === 'free' ? 'Available' : next.charAt(0).toUpperCase() + next.slice(1)}. Students have been notified live.`,
      );
    } catch (err) {
      setFormError(formatUserFacingError(err, 'Could not update availability.'));
    } finally {
      setSavingOverride(false);
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (bkPurpose.trim().length < 3) {
      setFormError('Enter a short purpose for this reservation.');
      return;
    }
    setFormBusy(true);
    try {
      await onRequestBooking({
        roomId: room.id,
        date: bkDate,
        startTime: bkStart,
        endTime: bkEnd,
        purpose: bkPurpose.trim(),
        organizer: bkOrganizer.trim() || user.name,
      });
      setFormSuccess('Booking request submitted with no conflicts.');
      setBkPurpose('');
      setActiveSubForm('none');
    } catch (err) {
      setFormError(formatUserFacingError(err, 'Could not submit booking.'));
    } finally {
      setFormBusy(false);
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (issDesc.trim().length < 4) {
      setFormError('Describe the issue briefly before submitting.');
      return;
    }
    setFormBusy(true);
    try {
      const result = await onReportIssue({
        roomId: room.id,
        category: issCategory,
        description: issDesc.trim(),
      });
      setFormSuccess(
        result.merged
          ? `Merged with the existing open ${issCategory} ticket for this room.`
          : `${issCategory} issue logged and routed to facility staff.`,
      );
      setIssDesc('');
      setActiveSubForm('none');
    } catch (err) {
      setFormError(formatUserFacingError(err, 'Could not report issue.'));
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#0B2545]/40 backdrop-blur-[1px] lg:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet-up lg:animate-drawer-in flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl lg:max-h-screen lg:w-[460px] lg:rounded-none">
        {/* Mobile drag affordance */}
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 lg:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="room-sheet-title" className="font-display text-xl font-bold text-[#0B2545] truncate">
              {getRoomFullTitle(room)}
            </h2>
            <p className="mt-0.5 text-xs text-[#4A5B70] flex items-center gap-1.5 flex-wrap">
              <span>{getFloorLabel(room.floor)}</span>
              <span aria-hidden="true">·</span>
              <span>{ROOM_CATEGORY_LABELS[room.category]}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 tabular-nums">
                <Users className="h-3 w-3" aria-hidden="true" />
                {room.capacity} seats
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room details"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[#33465C] hover:bg-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Live Status Banner */}
          <div className={`rounded-xl border p-4 text-center ${style.surface} ${style.border}`}>
            <span className={`block text-base font-bold ${style.text}`}>
              {computed.state === 'free' ? 'Available' : computed.stateLabel}
            </span>
            <span className="mt-0.5 block text-xs font-mono tabular-nums text-[#4A5B70]">
              {selectedDay} · {formatTimeDisplay(selectedTime)} IST
            </span>
            <p className="mt-2 text-sm text-[#0B2545]">{computed.reason}</p>
            {room.manualOverride !== 'none' && (room.overrideBy || room.overrideStartTime || room.overrideUntil) && (
              <p className="mt-1 text-xs text-[#4A5B70]">
                {room.overrideBy ? `Manual override by ${room.overrideBy}` : 'Manual override'}
                {(room.overrideStartTime || room.overrideUntil) && (
                  <span className="font-mono tabular-nums">
                    {' '}
                    ·{' '}
                    {room.overrideStartTime ? formatTimeDisplay(room.overrideStartTime) : ''}
                    {room.overrideStartTime && room.overrideUntil ? '–' : ''}
                    {!room.overrideStartTime && room.overrideUntil ? 'until ' : ''}
                    {room.overrideUntil ? formatTimeDisplay(room.overrideUntil) : ''}
                  </span>
                )}
              </p>
            )}
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {formError}
            </div>
          )}
          {(formSuccess || overrideFeedback) && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{formSuccess || overrideFeedback}</span>
            </div>
          )}

          {/* Availability Controls (Faculty / Staff / Admin) OR View-Only Notice (Student) */}
          {canEdit ? (
            <section
              aria-label="Change room availability"
              className="rounded-xl border border-slate-200 bg-[#F4F7FB]/60 p-3.5 space-y-3"
            >
              <div>
                <h3 className="text-xs font-semibold text-[#0B2545]">
                  Update availability, detail &amp; time
                </h3>
                <p className="mt-0.5 text-[11px] text-[#4A5B70]">
                  Only students receive a live notification when you save an update.
                </p>
              </div>
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Availability status">
                {OVERRIDE_OPTIONS.map((opt) => {
                  const isActive = draftOverride === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={savingOverride}
                      onClick={() => {
                        setDraftOverride(opt.value);
                        setFormError(null);
                      }}
                      aria-pressed={isActive}
                      className={`min-h-[42px] rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'border-[#0B2545] bg-[#0B2545] text-white'
                          : 'border-slate-200 bg-white text-[#33465C] hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {draftOverride !== 'none' && (
                <>
                  <div>
                    <label htmlFor="override-note" className="block text-xs font-medium text-[#0B2545]">
                      Detail / reason
                    </label>
                    <input
                      id="override-note"
                      type="text"
                      value={overrideNote}
                      onChange={(e) => setOverrideNote(e.target.value)}
                      maxLength={180}
                      placeholder="e.g., Shifted to Lab 2, or lecture ended early..."
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="override-from" className="block text-xs font-medium text-[#0B2545]">
                        From time (IST)
                      </label>
                      <input
                        id="override-from"
                        type="time"
                        value={overrideStartTime}
                        onChange={(e) => setOverrideStartTime(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="override-until" className="block text-xs font-medium text-[#0B2545]">
                        Until time (IST)
                      </label>
                      <input
                        id="override-until"
                        type="time"
                        value={overrideUntil}
                        onChange={(e) => setOverrideUntil(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              <button
                type="button"
                disabled={savingOverride}
                onClick={() => handleSetOverride(draftOverride)}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#0077B6] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#005F92] disabled:opacity-60"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>
                  {savingOverride
                    ? 'Saving update...'
                    : draftOverride === 'none'
                      ? 'Reset to auto schedule & notify students'
                      : 'Save update & notify students'}
                </span>
              </button>
            </section>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-[#F4F7FB] px-3.5 py-3 text-xs text-[#4A5B70]">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[#0077B6]" aria-hidden="true" />
              <span>
                {user.role === 'student'
                  ? 'View-only access. Students can check whether a class or lab is available, occupied, or booked, and receive live updates from faculty.'
                  : 'Only faculty have authority to change class and lab availability.'}
              </span>
            </div>
          )}

          {/* Quick Actions (Book / Report Issue) */}
          {(canBook || canReport) && (
            <div className="flex flex-wrap gap-2">
              {canBook && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveSubForm((v) => (v === 'booking' ? 'none' : 'booking'))
                  }
                  className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeSubForm === 'booking'
                      ? 'border-[#0077B6] bg-[#0077B6] text-white'
                      : 'border-slate-200 bg-white text-[#0B2545] hover:bg-[#F4F7FB]'
                  }`}
                >
                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Request booking</span>
                </button>
              )}
              {canReport && (
                <button
                  type="button"
                  onClick={() => setActiveSubForm((v) => (v === 'issue' ? 'none' : 'issue'))}
                  className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeSubForm === 'issue'
                      ? 'border-[#B45309] bg-[#B45309] text-white'
                      : 'border-slate-200 bg-white text-[#0B2545] hover:bg-[#F4F7FB]'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Flag issue</span>
                </button>
              )}
            </div>
          )}

          {/* Inline Booking Form */}
          {activeSubForm === 'booking' && canBook && (
            <form
              onSubmit={handleBookingSubmit}
              className="space-y-3 border-y border-slate-200 py-4"
            >
              <h3 className="text-xs font-semibold text-[#0B2545]">New booking request</h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <label htmlFor="bk-date" className="block text-[11px] text-[#4A5B70]">
                    Date
                  </label>
                  <input
                    id="bk-date"
                    type="date"
                    value={bkDate}
                    onChange={(e) => setBkDate(e.target.value)}
                    required
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2.5 text-xs text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-start" className="block text-[11px] text-[#4A5B70]">
                    Start
                  </label>
                  <input
                    id="bk-start"
                    type="time"
                    value={bkStart}
                    onChange={(e) => setBkStart(e.target.value)}
                    required
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-mono text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-end" className="block text-[11px] text-[#4A5B70]">
                    End
                  </label>
                  <input
                    id="bk-end"
                    type="time"
                    value={bkEnd}
                    onChange={(e) => setBkEnd(e.target.value)}
                    required
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-mono text-[#0B2545]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="bk-org" className="block text-[11px] text-[#4A5B70]">
                  Club / Organizer
                </label>
                <input
                  id="bk-org"
                  type="text"
                  value={bkOrganizer}
                  onChange={(e) => setBkOrganizer(e.target.value)}
                  placeholder="TSEC CodeCell"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545]"
                />
              </div>
              <div>
                <label htmlFor="bk-purpose" className="block text-[11px] text-[#4A5B70]">
                  Purpose
                </label>
                <input
                  id="bk-purpose"
                  type="text"
                  value={bkPurpose}
                  onChange={(e) => setBkPurpose(e.target.value)}
                  placeholder="Workshop, review meeting, or seminar"
                  required
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSubForm('none')}
                  className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="h-9 rounded-lg bg-[#0077B6] px-4 text-xs font-medium text-white hover:bg-[#005F92] disabled:opacity-60"
                >
                  {formBusy ? 'Checking...' : 'Submit request'}
                </button>
              </div>
            </form>
          )}

          {/* Inline Issue Form */}
          {activeSubForm === 'issue' && canReport && (
            <form
              onSubmit={handleIssueSubmit}
              className="space-y-3 border-y border-slate-200 py-4"
            >
              <h3 className="text-xs font-semibold text-[#0B2545]">Flag equipment issue</h3>
              <div className="flex flex-wrap gap-1.5">
                {ISSUE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setIssCategory(cat)}
                    className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                      issCategory === cat
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-white text-[#33465C]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="iss-desc" className="block text-[11px] text-[#4A5B70]">
                  What needs attention?
                </label>
                <textarea
                  id="iss-desc"
                  rows={2}
                  value={issDesc}
                  onChange={(e) => setIssDesc(e.target.value)}
                  placeholder="Duplicate open reports in this room are merged automatically."
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#0B2545]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSubForm('none')}
                  className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="h-9 rounded-lg bg-[#B45309] px-4 text-xs font-medium text-white disabled:opacity-60"
                >
                  {formBusy ? 'Submitting...' : 'Submit flag'}
                </button>
              </div>
            </form>
          )}

          {/* Amenities — clean unboxed text with separators */}
          <section>
            <h3 className="text-xs font-semibold text-[#0B2545]">Amenities &amp; equipment</h3>
            <p className="mt-1 text-sm text-[#4A5B70]">
              {room.amenities.length > 0 ? room.amenities.join(' · ') : 'Standard seating'}
            </p>
          </section>

          {/* Active Health Flags */}
          {computed.openIssues.length > 0 && (
            <section className="border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold text-[#B45309] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Active facility warnings ({computed.openIssues.length})</span>
              </h3>
              <ul className="mt-2 divide-y divide-slate-100">
                {computed.openIssues.map((iss) => (
                  <li key={iss.id} className="py-2">
                    <div className="flex items-center justify-between text-xs font-medium text-[#0B2545]">
                      <span>{iss.category}</span>
                      <span className="text-[#4A5B70] tabular-nums">
                        {iss.reportCount} {iss.reportCount === 1 ? 'report' : 'reports merged'} ·{' '}
                        {iss.status === 'in_progress' ? 'In progress' : 'Open'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#4A5B70]">{iss.description}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Day Schedule Timeline */}
          <section className="border-t border-slate-200 pt-4">
            <h3 className="text-xs font-semibold text-[#0B2545] flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#0077B6]" aria-hidden="true" />
              <span>{selectedDay} schedule</span>
            </h3>
            {daySlots.length === 0 && dayBookings.length === 0 ? (
              <p className="mt-2 text-sm text-[#4A5B70]">
                No lectures or bookings scheduled for {selectedDay}.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {daySlots.map((slot) => (
                  <li key={slot.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          slot.status === 'cancelled'
                            ? 'text-slate-400 line-through'
                            : 'text-[#0B2545]'
                        }`}
                      >
                        {slot.subject}
                      </div>
                      <div className="text-xs text-[#4A5B70]">
                        {slot.division} · {slot.facultyName}
                        {slot.status === 'cancelled' ? ' · Cancelled' : ''}
                        {slot.status === 'rescheduled' ? ' · Rescheduled' : ''}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[#33465C]">
                      {slot.startTime}–{slot.endTime}
                    </span>
                  </li>
                ))}
                {dayBookings.map((bk) => (
                  <li key={bk.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0B2545]">{bk.purpose}</div>
                      <div className="text-xs text-[#B45309]">
                        {bk.organizer} · {bk.status === 'approved' ? 'Approved booking' : 'Pending approval'}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[#33465C]">
                      {bk.startTime}–{bk.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
