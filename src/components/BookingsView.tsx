import React, { useMemo, useState } from 'react';
import { CalendarPlus, Check, CheckCircle2, X, XCircle } from 'lucide-react';
import { formatTimeDisplay, getTodayIsoDate, hasPermission } from '../../shared/logic';
import { BookingRequest, BookingStatus, PublicUser, RoomRecord } from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';
import { formatDateShort, getFloorLabel, getRoomFullTitle } from '../lib/format';

interface BookingsViewProps {
  user: PublicUser;
  rooms: RoomRecord[];
  bookings: BookingRequest[];
  onCreateBooking: (input: {
    roomId: string;
    date: string;
    startTime: string;
    endTime: string;
    purpose: string;
    organizer: string;
    autoApprove?: boolean;
  }) => Promise<void>;
  onDecideBooking: (
    bookingId: string,
    decision: 'approved' | 'rejected',
    note: string,
  ) => Promise<void>;
}

export const BookingsView: React.FC<BookingsViewProps> = ({
  user,
  rooms,
  bookings,
  onCreateBooking,
  onDecideBooking,
}) => {
  const canApprove = hasPermission(user, 'approve_bookings');
  const canRequest = hasPermission(user, 'request_bookings') || canApprove;

  const [statusTab, setStatusTab] = useState<BookingStatus>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [roomId, setRoomId] = useState(rooms[0]?.id ?? '');
  const [date, setDate] = useState(getTodayIsoDate());
  const [startTime, setStartTime] = useState('15:00');
  const [endTime, setEndTime] = useState('16:30');
  const [organizer, setOrganizer] = useState(user.department || user.name);
  const [purpose, setPurpose] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0 };
    for (const b of bookings) c[b.status] += 1;
    return c;
  }, [bookings]);

  const visible = useMemo(() => {
    return bookings.filter((b) => b.status === statusTab);
  }, [bookings, statusTab]);

  const handleDecision = async (booking: BookingRequest, decision: 'approved' | 'rejected') => {
    setBusyId(booking.id);
    setError(null);
    setFeedback(null);
    try {
      await onDecideBooking(booking.id, decision, (notes[booking.id] ?? '').trim());
      setFeedback(`Booking "${booking.purpose}" marked ${decision}.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save booking decision.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (purpose.trim().length < 3) {
      setError('Enter a clear purpose for this booking.');
      return;
    }
    setFormBusy(true);
    try {
      await onCreateBooking({
        roomId,
        date,
        startTime,
        endTime,
        purpose: purpose.trim(),
        organizer: organizer.trim() || user.name,
        autoApprove: canApprove && autoApprove,
      });
      setPurpose('');
      setModalOpen(false);
      setStatusTab(canApprove && autoApprove ? 'approved' : 'pending');
      setFeedback(
        canApprove && autoApprove
          ? 'Room reserved and immediately approved.'
          : 'Booking request submitted for faculty review.',
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to submit booking.'));
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B2545]">
            {canApprove ? 'Bookings & Approval Queue' : 'Room Booking Requests'}
          </h2>
          <p className="mt-0.5 text-sm text-[#4A5B70]">
            The conflict engine blocks overlapping lectures and approved club reservations automatically.
          </p>
        </div>

        {canRequest && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0077B6] px-4 text-sm font-medium text-white hover:bg-[#005F92] whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            <span>New request</span>
          </button>
        )}
      </div>

      {/* Status Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist">
        {(
          [
            { id: 'pending', label: 'Pending', count: counts.pending },
            { id: 'approved', label: 'Approved', count: counts.approved },
            { id: 'rejected', label: 'Rejected', count: counts.rejected },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={statusTab === t.id}
            onClick={() => setStatusTab(t.id)}
            className={`min-h-[38px] rounded-md px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
              statusTab === t.id
                ? 'bg-[#0B2545] text-white'
                : 'text-[#33465C] hover:bg-[#F4F7FB]'
            }`}
          >
            {t.label}{' '}
            <span
              className={`ml-1 font-mono text-xs tabular-nums ${
                statusTab === t.id ? 'text-sky-200' : 'text-[#4A5B70]'
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {error && !modalOpen && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-[#4A5B70]">
          No {statusTab} booking requests right now.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((bk) => {
            const room = roomMap.get(bk.roomId);
            const busy = busyId === bk.id;
            return (
              <article
                key={bk.id}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="text-base font-semibold text-[#0B2545]">{bk.purpose}</h3>
                      <span
                        className={`text-xs font-semibold ${
                          bk.status === 'approved'
                            ? 'text-[#15803D]'
                            : bk.status === 'rejected'
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {bk.status === 'approved'
                          ? 'Approved'
                          : bk.status === 'rejected'
                            ? 'Rejected'
                            : 'Pending review'}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A5B70] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium text-[#0077B6]">
                        {room ? `${getRoomFullTitle(room)} (${getFloorLabel(room.floor)})` : bk.roomId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateShort(bk.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatTimeDisplay(bk.startTime)}–{formatTimeDisplay(bk.endTime)}
                      </span>
                    </p>
                    <p className="text-xs text-[#4A5B70]">
                      Organizer: <strong className="font-medium text-[#0B2545]">{bk.organizer}</strong> ·
                      Requested by {bk.requestedByName}
                    </p>
                    {bk.approvedBy && (
                      <p className="text-xs text-[#4A5B70]">
                        Reviewed by {bk.approvedBy}
                        {bk.decisionNote ? ` — "${bk.decisionNote}"` : ''}
                      </p>
                    )}
                  </div>

                  {canApprove && bk.status === 'pending' && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:w-[420px] shrink-0">
                      <label htmlFor={`note-${bk.id}`} className="sr-only">
                        Optional review note
                      </label>
                      <input
                        id={`note-${bk.id}`}
                        type="text"
                        value={notes[bk.id] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [bk.id]: e.target.value }))}
                        placeholder="Optional note..."
                        className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-xs text-[#0B2545]"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(bk, 'approved')}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#15803D] px-3 text-xs font-medium text-white hover:bg-[#166534] whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(bk, 'rejected')}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* New Booking Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-bk-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="animate-sheet-up w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 id="new-bk-title" className="font-display text-lg font-bold text-[#0B2545]">
                Request room booking
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close booking form"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="nb-room" className="block text-xs font-medium text-[#0B2545]">
                  Room or lab
                </label>
                <select
                  id="nb-room"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {getFloorLabel(r.floor)} — {getRoomFullTitle(r)} ({r.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label htmlFor="nb-date" className="block text-xs font-medium text-[#0B2545]">
                    Date
                  </label>
                  <input
                    id="nb-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="nb-start" className="block text-xs font-medium text-[#0B2545]">
                    Start
                  </label>
                  <input
                    id="nb-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-mono text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="nb-end" className="block text-xs font-medium text-[#0B2545]">
                    End
                  </label>
                  <input
                    id="nb-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-mono text-[#0B2545]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="nb-org" className="block text-xs font-medium text-[#0B2545]">
                  Club / Organizer
                </label>
                <input
                  id="nb-org"
                  type="text"
                  value={organizer}
                  onChange={(e) => setOrganizer(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                />
              </div>
              <div>
                <label htmlFor="nb-purpose" className="block text-xs font-medium text-[#0B2545]">
                  Purpose
                </label>
                <input
                  id="nb-purpose"
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Hackathon mentoring, club orientation, guest lecture..."
                  required
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                />
              </div>
              {canApprove && (
                <label className="flex items-center gap-2 text-xs text-[#0B2545] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0077B6]"
                  />
                  <span>Approve immediately as reviewer</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-11 rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="h-11 rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white hover:bg-[#133661] disabled:opacity-60"
                >
                  {formBusy ? 'Checking conflicts...' : 'Submit request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
