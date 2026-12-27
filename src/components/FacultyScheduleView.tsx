import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { formatTimeDisplay, hasPermission, parseTimeToMinutes } from '../../shared/logic';
import {
  DAYS_OF_WEEK,
  DayOfWeek,
  PublicUser,
  RoomRecord,
  SlotStatus,
  TimetableSlot,
} from '../../shared/types';
import type { DirectoryEntry } from '../lib/api';
import { formatUserFacingError } from '../lib/firebase';
import { getFloorLabel, getRoomFullTitle } from '../lib/format';

interface FacultyScheduleViewProps {
  user: PublicUser;
  rooms: RoomRecord[];
  slots: TimetableSlot[];
  directory: DirectoryEntry[];
  initialDay: DayOfWeek;
  onCreateSlot: (input: {
    roomId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    subject: string;
    division: string;
    facultyId?: string;
  }) => Promise<void>;
  onUpdateSlot: (
    slotId: string,
    input: {
      roomId?: string;
      dayOfWeek?: DayOfWeek;
      startTime?: string;
      endTime?: string;
      subject?: string;
      division?: string;
      status?: SlotStatus;
    },
  ) => Promise<void>;
  onDeleteSlot: (slotId: string) => Promise<void>;
}

export const FacultyScheduleView: React.FC<FacultyScheduleViewProps> = ({
  user,
  rooms,
  slots,
  directory,
  initialDay,
  onCreateSlot,
  onUpdateSlot,
  onDeleteSlot,
}) => {
  const canManageAll =
    hasPermission(user, 'manage_allocations') || hasPermission(user, 'manage_users');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(initialDay);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);

  const [subject, setSubject] = useState('');
  const [division, setDivision] = useState('');
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? '');
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>(initialDay);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [facultyId, setFacultyId] = useState(user.id);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const effectiveScope = canManageAll ? scope : 'mine';

  const dayCounts = useMemo(() => {
    const map: Record<DayOfWeek, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0 };
    for (const s of slots) {
      if (effectiveScope === 'mine' && s.facultyId !== user.id) continue;
      if (s.status !== 'cancelled') map[s.dayOfWeek] += 1;
    }
    return map;
  }, [slots, effectiveScope, user.id]);

  const visibleSlots = useMemo(() => {
    return slots
      .filter((s) => s.dayOfWeek === selectedDay)
      .filter((s) => (effectiveScope === 'mine' ? s.facultyId === user.id : true))
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  }, [slots, selectedDay, effectiveScope, user.id]);

  const openNewSlot = () => {
    setEditingSlot(null);
    setSubject('');
    setDivision('');
    setRoomId(rooms[0]?.id ?? '');
    setDayOfWeek(selectedDay);
    setStartTime('10:00');
    setEndTime('11:00');
    setFacultyId(user.id);
    setError(null);
    setEditorOpen(true);
  };

  const openEditSlot = (slot: TimetableSlot) => {
    setEditingSlot(slot);
    setSubject(slot.subject);
    setDivision(slot.division);
    setRoomId(slot.roomId);
    setDayOfWeek(slot.dayOfWeek);
    setStartTime(slot.startTime);
    setEndTime(slot.endTime);
    setFacultyId(slot.facultyId);
    setError(null);
    setEditorOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (subject.trim().length < 2) {
      setError('Enter a subject or lab title.');
      return;
    }
    setFormBusy(true);
    try {
      if (editingSlot) {
        const changedTimingOrRoom =
          editingSlot.roomId !== roomId ||
          editingSlot.dayOfWeek !== dayOfWeek ||
          editingSlot.startTime !== startTime ||
          editingSlot.endTime !== endTime;
        await onUpdateSlot(editingSlot.id, {
          roomId,
          dayOfWeek,
          startTime,
          endTime,
          subject: subject.trim(),
          division: division.trim() || 'General',
          status:
            editingSlot.status === 'cancelled'
              ? 'scheduled'
              : changedTimingOrRoom
                ? 'rescheduled'
                : 'scheduled',
        });
        setFeedback('Teaching slot updated and broadcast to campus.');
      } else {
        await onCreateSlot({
          roomId,
          dayOfWeek,
          startTime,
          endTime,
          subject: subject.trim(),
          division: division.trim() || 'General',
          facultyId: canManageAll ? facultyId : undefined,
        });
        setFeedback('New teaching slot added to the live schedule.');
      }
      setSelectedDay(dayOfWeek);
      setEditorOpen(false);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save schedule slot.'));
    } finally {
      setFormBusy(false);
    }
  };

  const handleToggleCancel = async (slot: TimetableSlot) => {
    setBusyId(slot.id);
    setFeedback(null);
    setError(null);
    try {
      const nextStatus: SlotStatus = slot.status === 'cancelled' ? 'scheduled' : 'cancelled';
      await onUpdateSlot(slot.id, { status: nextStatus });
      setFeedback(
        nextStatus === 'cancelled'
          ? `Cancelled ${slot.subject}. The assigned room is now shown as open.`
          : `Restored ${slot.subject} to the live schedule.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update class status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (slot: TimetableSlot) => {
    setBusyId(slot.id);
    setFeedback(null);
    setError(null);
    try {
      await onDeleteSlot(slot.id);
      setFeedback(`Removed ${slot.subject} from the recurring timetable.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to delete slot.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B2545]">
            {effectiveScope === 'mine' ? 'My Teaching Schedule' : 'All Campus Classes'}
          </h2>
          <p className="mt-0.5 text-sm text-[#4A5B70]">
            Cancel, reschedule, or move rooms from anywhere — changes release rooms immediately.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canManageAll && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                  scope === 'mine' ? 'bg-[#0B2545] text-white' : 'text-[#33465C]'
                }`}
              >
                My classes
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                  scope === 'all' ? 'bg-[#0B2545] text-white' : 'text-[#33465C]'
                }`}
              >
                All faculty
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openNewSlot}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0077B6] px-4 text-sm font-medium text-white hover:bg-[#005F92] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add class</span>
          </button>
        </div>
      </div>

      {/* Horizontal Day Strip (thumb-friendly mobile scroller) */}
      <div
        className="grid grid-cols-6 gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5"
        role="tablist"
        aria-label="Select teaching day"
      >
        {DAYS_OF_WEEK.map((day) => {
          const active = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedDay(day)}
              className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg px-2 py-1.5 transition-colors ${
                active
                  ? 'bg-[#0B2545] text-white'
                  : 'text-[#33465C] hover:bg-[#F4F7FB]'
              }`}
            >
              <span className="text-xs font-semibold">{day}</span>
              <span
                className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                  active ? 'text-sky-200' : 'text-[#4A5B70]'
                }`}
              >
                {dayCounts[day]}
              </span>
            </button>
          );
        })}
      </div>

      {error && !editorOpen && (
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

      {/* Class Cards */}
      {visibleSlots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <CalendarClock className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[#0B2545]">
            No classes scheduled on {selectedDay}
          </h3>
          <p className="mt-1 text-sm text-[#4A5B70]">
            Add a lecture, lab session, or extra tutorial whenever you need to reserve a room.
          </p>
          <button
            type="button"
            onClick={openNewSlot}
            className="mt-4 h-10 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white"
          >
            Add class for {selectedDay}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleSlots.map((slot) => {
            const room = roomMap.get(slot.roomId);
            const isCancelled = slot.status === 'cancelled';
            const isBusy = busyId === slot.id;
            const canEditThis = canManageAll || slot.facultyId === user.id;

            return (
              <article
                key={slot.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isCancelled
                    ? 'border-slate-200 bg-slate-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-[84px] shrink-0 font-mono text-xs tabular-nums">
                      <div className={`font-semibold ${isCancelled ? 'text-slate-400' : 'text-[#0B2545]'}`}>
                        {formatTimeDisplay(slot.startTime)}
                      </div>
                      <div className="text-[#4A5B70]">{formatTimeDisplay(slot.endTime)}</div>
                    </div>

                    <div className="min-w-0">
                      <h3
                        className={`text-base font-semibold leading-snug ${
                          isCancelled ? 'text-slate-400 line-through' : 'text-[#0B2545]'
                        }`}
                      >
                        {slot.subject}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#4A5B70]">
                        <span className="font-medium text-[#0077B6]">
                          {room ? getRoomFullTitle(room) : slot.roomId}
                        </span>
                        {room ? ` (${getFloorLabel(room.floor)})` : ''}
                        {` · ${slot.division}`}
                        {effectiveScope === 'all' ? ` · ${slot.facultyName}` : ''}
                        {isCancelled && (
                          <span className="ml-2 font-semibold text-[#B91C1C]">Cancelled</span>
                        )}
                        {slot.status === 'rescheduled' && (
                          <span className="ml-2 font-semibold text-[#B45309]">Rescheduled</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {canEditThis && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditSlot(slot)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0B2545] hover:bg-[#F4F7FB] sm:flex-none whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Move / Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleCancel(slot)}
                        className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium sm:flex-none whitespace-nowrap ${
                          isCancelled
                            ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                            : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                        }`}
                      >
                        {isCancelled ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cancel class</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(slot)}
                        aria-label={`Delete ${slot.subject} on ${slot.dayOfWeek}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Slot Sheet */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="slot-editor-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
        >
          <div className="animate-sheet-up w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 id="slot-editor-title" className="font-display text-lg font-bold text-[#0B2545]">
                {editingSlot ? 'Reschedule or move class' : 'Add teaching slot'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close schedule editor"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-[#33465C]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveSlot} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="slot-subject" className="block text-xs font-medium text-[#0B2545]">
                  Subject / Session title
                </label>
                <input
                  id="slot-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Operating Systems"
                  required
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="slot-division" className="block text-xs font-medium text-[#0B2545]">
                    Division / Batch
                  </label>
                  <input
                    id="slot-division"
                    type="text"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    placeholder="SE Comps A"
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="slot-room" className="block text-xs font-medium text-[#0B2545]">
                    Room or lab
                  </label>
                  <select
                    id="slot-room"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {getFloorLabel(r.floor)} — {getRoomFullTitle(r)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="slot-day" className="block text-xs font-medium text-[#0B2545]">
                    Day
                  </label>
                  <select
                    id="slot-day"
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm text-[#0B2545]"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="slot-start" className="block text-xs font-medium text-[#0B2545]">
                    Start
                  </label>
                  <input
                    id="slot-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-mono text-[#0B2545]"
                  />
                </div>
                <div>
                  <label htmlFor="slot-end" className="block text-xs font-medium text-[#0B2545]">
                    End
                  </label>
                  <input
                    id="slot-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-mono text-[#0B2545]"
                  />
                </div>
              </div>

              {canManageAll && !editingSlot && (
                <div>
                  <label htmlFor="slot-faculty" className="block text-xs font-medium text-[#0B2545]">
                    Assigned faculty
                  </label>
                  <select
                    id="slot-faculty"
                    value={facultyId}
                    onChange={(e) => setFacultyId(e.target.value)}
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                  >
                    {directory.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.department})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="h-11 rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="h-11 rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white hover:bg-[#133661] disabled:opacity-60"
                >
                  {formBusy ? 'Saving...' : editingSlot ? 'Save changes' : 'Add to schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
