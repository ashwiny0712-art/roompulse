import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Check, Search, X } from 'lucide-react';
import {
  computeRoomStatus,
  getCurrentCampusClock,
  getNextDateForDay,
  getTodayIsoDate,
} from '../../shared/logic';
import {
  BookingRequest,
  DayOfWeek,
  EquipmentIssue,
  ManualOverride,
  RoomRecord,
  TimetableSlot,
} from '../../shared/types';
import { formatUserFacingError } from '../lib/firebase';
import { getFloorLabel, getRoomFullTitle, getStatusStyles } from '../lib/format';

interface StaffAllocationViewProps {
  rooms: RoomRecord[];
  slots: TimetableSlot[];
  bookings: BookingRequest[];
  issues: EquipmentIssue[];
  selectedDay: DayOfWeek;
  selectedTime: string;
  canEditAvailability: boolean;
  onUpdateAvailability: (
    roomId: string,
    override: ManualOverride,
    details: { note: string; startTime: string; until: string },
  ) => Promise<void>;
  onReassignSlot: (slotId: string, newRoomId: string) => Promise<void>;
  onSelectRoom: (roomId: string) => void;
}

export const StaffAllocationView: React.FC<StaffAllocationViewProps> = ({
  rooms,
  slots,
  bookings,
  issues,
  selectedDay,
  selectedTime,
  canEditAvailability,
  onUpdateAvailability,
  onReassignSlot,
  onSelectRoom,
}) => {
  const [floorFilter, setFloorFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'free' | 'occupied' | 'maintenance' | 'flagged'>('all');
  const [query, setQuery] = useState('');
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);
  const [reassignTarget, setReassignTarget] = useState<{
    slot: TimetableSlot;
    currentRoom: RoomRecord;
  } | null>(null);
  const [destinationRoomId, setDestinationRoomId] = useState('');
  const [detailTarget, setDetailTarget] = useState<RoomRecord | null>(null);
  const [detailStatus, setDetailStatus] = useState<ManualOverride>('free');
  const [detailNote, setDetailNote] = useState('');
  const [detailStart, setDetailStart] = useState('');
  const [detailUntil, setDetailUntil] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedDate = useMemo(() => {
    const todayClock = getCurrentCampusClock();
    return selectedDay === todayClock.day ? getTodayIsoDate() : getNextDateForDay(selectedDay);
  }, [selectedDay]);

  const computed = useMemo(() => {
    return rooms.map((room) =>
      computeRoomStatus(room, slots, bookings, issues, {
        day: selectedDay,
        time: selectedTime,
        date: selectedDate,
      }),
    );
  }, [rooms, slots, bookings, issues, selectedDay, selectedTime, selectedDate]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return computed.filter((item) => {
      if (floorFilter !== 'all' && item.room.floor !== floorFilter) return false;
      if (statusFilter === 'free' && item.state !== 'free') return false;
      if (statusFilter === 'occupied' && item.state !== 'occupied') return false;
      if (statusFilter === 'maintenance' && item.state !== 'maintenance') return false;
      if (statusFilter === 'flagged' && item.openIssues.length === 0) return false;
      if (q) {
        const hay = `${item.room.roomNumber} ${item.room.name} ${item.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [computed, floorFilter, statusFilter, query]);

  const freeDestinations = useMemo(() => {
    if (!reassignTarget) return [];
    return computed.filter(
      (c) => c.state === 'free' && c.room.id !== reassignTarget.currentRoom.id,
    );
  }, [computed, reassignTarget]);

  const handleQuickToggle = async (room: RoomRecord, next: ManualOverride) => {
    setBusyRoomId(room.id);
    setError(null);
    setFeedback(null);
    try {
      const targetOverride = room.manualOverride === next ? 'none' : next;
      const note =
        targetOverride === 'maintenance'
          ? 'Held by facility staff'
          : targetOverride === 'occupied'
            ? 'Allocated by staff'
            : targetOverride === 'free'
              ? 'Released by staff'
              : '';
      await onUpdateAvailability(room.id, targetOverride, {
        note,
        startTime: targetOverride === 'none' ? '' : selectedTime,
        until: '',
      });
      setFeedback(
        `${getRoomFullTitle(room)} updated to ${
          targetOverride === 'none' ? 'Auto schedule' : targetOverride
        }. Students have been notified live.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update room status.'));
    } finally {
      setBusyRoomId(null);
    }
  };

  const openDetailEditor = (room: RoomRecord) => {
    setDetailTarget(room);
    setDetailStatus(room.manualOverride === 'none' ? 'free' : room.manualOverride);
    setDetailNote(room.overrideNote || '');
    setDetailStart(room.overrideStartTime || selectedTime);
    setDetailUntil(room.overrideUntil || '');
    setError(null);
  };

  const handleSaveDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTarget) return;
    if (detailStatus !== 'none' && detailStart && detailUntil && detailUntil <= detailStart) {
      setError('End time must be after start time.');
      return;
    }
    setBusyRoomId(detailTarget.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateAvailability(detailTarget.id, detailStatus, {
        note: detailStatus === 'none' ? '' : detailNote.trim(),
        startTime: detailStatus === 'none' ? '' : detailStart,
        until: detailStatus === 'none' ? '' : detailUntil,
      });
      setFeedback(
        `Saved ${getRoomFullTitle(detailTarget)} (${
          detailStatus === 'none' ? 'Auto schedule' : detailStatus
        }). Students have been notified live.`,
      );
      setDetailTarget(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save update.'));
    } finally {
      setBusyRoomId(null);
    }
  };

  const openReassign = (slot: TimetableSlot, currentRoom: RoomRecord) => {
    setReassignTarget({ slot, currentRoom });
    const firstFree = computed.find((c) => c.state === 'free' && c.room.id !== currentRoom.id);
    setDestinationRoomId(firstFree?.room.id ?? rooms.find((r) => r.id !== currentRoom.id)?.id ?? '');
    setError(null);
  };

  const handleConfirmReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTarget || !destinationRoomId) return;
    setError(null);
    setFeedback(null);
    setBusyRoomId(reassignTarget.currentRoom.id);
    try {
      await onReassignSlot(reassignTarget.slot.id, destinationRoomId);
      const dest = rooms.find((r) => r.id === destinationRoomId);
      setFeedback(
        `Moved ${reassignTarget.slot.subject} to ${dest ? getRoomFullTitle(dest) : destinationRoomId}.`,
      );
      setReassignTarget(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to reassign room.'));
    } finally {
      setBusyRoomId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center sm:text-left">
        <h2 className="font-display text-2xl font-bold text-[#0B2545]">Room Allocations Desk</h2>
        <p className="mt-0.5 text-sm text-[#4A5B70]">
          {canEditAvailability
            ? 'Room status overrides and live session reassignments built for mobile walkthroughs.'
            : 'Reassign active sessions across available rooms. Class and lab availability changes are reserved for faculty.'}
        </p>
      </div>

      {!canEditAvailability && (
        <div className="rounded-xl border border-slate-200 bg-[#F4F7FB] px-4 py-3 text-center text-xs text-[#4A5B70]">
          Only faculty can change class and lab availability. You can reassign active sessions and
          view live room statuses here.
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="alloc-search" className="sr-only">
            Search rooms to allocate
          </label>
          <input
            id="alloc-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by room number, lab, or active class..."
            className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm text-[#0B2545]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <label htmlFor="alloc-floor" className="sr-only">
            Filter floor
          </label>
          <select
            id="alloc-floor"
            value={floorFilter}
            onChange={(e) =>
              setFloorFilter(e.target.value === 'all' ? 'all' : (Number(e.target.value) as 1 | 2 | 3 | 4))
            }
            className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#0B2545]"
          >
            <option value="all">All floors</option>
            <option value="1">1st Floor</option>
            <option value="2">2nd Floor</option>
            <option value="3">3rd Floor</option>
            <option value="4">4th Floor</option>
          </select>

          <label htmlFor="alloc-status" className="sr-only">
            Filter status
          </label>
          <select
            id="alloc-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#0B2545]"
          >
            <option value="all">All statuses</option>
            <option value="free">Free</option>
            <option value="occupied">Occupied</option>
            <option value="maintenance">Maintenance</option>
            <option value="flagged">Has health flag</option>
          </select>
        </div>
      </div>

      {error && !reassignTarget && !detailTarget && (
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

      {/* Allocation Rows */}
      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {visible.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#4A5B70]">
            No rooms match that filter.
          </div>
        ) : (
          visible.map((item) => {
            const style = getStatusStyles(item.state);
            const busy = busyRoomId === item.room.id;
            return (
              <div
                key={item.room.id}
                className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectRoom(item.room.id)}
                      className="text-sm font-semibold text-[#0B2545] hover:text-[#0077B6] text-left"
                    >
                      {getRoomFullTitle(item.room)}
                    </button>
                    <span className={`text-xs font-semibold ${style.text}`}>
                      {item.state === 'free' ? 'Available' : item.stateLabel}
                    </span>
                    <span className="text-xs text-[#4A5B70]">
                      · {getFloorLabel(item.room.floor)} · {item.room.capacity} seats
                    </span>
                    {item.room.manualOverride !== 'none' && (
                      <span className="text-xs text-[#0077B6]">· Manual</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#4A5B70] truncate">{item.reason}</p>
                  {item.openIssues.length > 0 && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {item.openIssues
                          .map((i) => `${i.category} (${i.reportCount})`)
                          .join(', ')}
                      </span>
                    </p>
                  )}
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canEditAvailability &&
                    (['free', 'occupied', 'maintenance'] as const).map((mode) => {
                      const isOverrideActive = item.room.manualOverride === mode;
                      const label =
                        mode === 'free' ? 'Available' : mode === 'occupied' ? 'Occupied' : 'Maint.';
                      return (
                        <button
                          key={mode}
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickToggle(item.room, mode)}
                          aria-label={`Set ${getRoomFullTitle(item.room)} to ${label}`}
                          className={`min-h-[40px] flex-1 rounded-lg border px-3 text-xs font-medium transition-colors sm:flex-none whitespace-nowrap ${
                            isOverrideActive
                              ? mode === 'free'
                                ? 'border-[#15803D] bg-[#15803D] text-white'
                                : mode === 'occupied'
                                  ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                                  : 'border-[#B45309] bg-[#B45309] text-white'
                              : 'border-slate-200 bg-white text-[#33465C] hover:bg-[#F4F7FB]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}

                  {canEditAvailability && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openDetailEditor(item.room)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-[#F4F7FB] px-3 text-xs font-medium text-[#0B2545] hover:bg-[#E7F1FA] whitespace-nowrap"
                    >
                      Detail &amp; time
                    </button>
                  )}

                  {item.activeSlot && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openReassign(item.activeSlot!, item.room)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-[#0077B6]/30 bg-[#F4F7FB] px-3 text-xs font-medium text-[#0077B6] hover:bg-[#E7F1FA] whitespace-nowrap"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reassign</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Reassign Active Slot Sheet */}
      {reassignTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReassignTarget(null);
          }}
        >
          <div className="animate-sheet-up w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 id="reassign-title" className="font-display text-lg font-bold text-[#0B2545]">
                Reassign active session
              </h3>
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                aria-label="Close reassign modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 rounded-lg border border-slate-200 bg-[#F4F7FB] p-3 text-xs text-[#33465C]">
              <div className="font-semibold text-[#0B2545]">{reassignTarget.slot.subject}</div>
              <div className="mt-0.5">
                {reassignTarget.slot.division} · {reassignTarget.slot.facultyName} · Currently in{' '}
                {getRoomFullTitle(reassignTarget.currentRoom)}
              </div>
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleConfirmReassign} className="mt-4 space-y-4">
              <div>
                <label htmlFor="dest-room" className="block text-xs font-medium text-[#0B2545]">
                  Move to room or lab ({freeDestinations.length} free right now)
                </label>
                <select
                  id="dest-room"
                  value={destinationRoomId}
                  onChange={(e) => setDestinationRoomId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                >
                  {freeDestinations.length > 0 && (
                    <optgroup label="Free right now">
                      {freeDestinations.map((c) => (
                        <option key={c.room.id} value={c.room.id}>
                          {getFloorLabel(c.room.floor)} — {getRoomFullTitle(c.room)} ({c.room.capacity} seats)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Other rooms">
                    {computed
                      .filter(
                        (c) => c.state !== 'free' && c.room.id !== reassignTarget.currentRoom.id,
                      )
                      .map((c) => (
                        <option key={c.room.id} value={c.room.id}>
                          {getFloorLabel(c.room.floor)} — {getRoomFullTitle(c.room)} ({c.stateLabel})
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReassignTarget(null)}
                  className="h-11 rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-11 rounded-lg bg-[#0077B6] px-5 text-sm font-medium text-white hover:bg-[#005F92]"
                >
                  Confirm move
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Detail & Time Modal */}
      {canEditAvailability && detailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2545]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-time-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTarget(null);
          }}
        >
          <div className="animate-sheet-up w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 id="detail-time-title" className="font-display text-lg font-bold text-[#0B2545]">
                  {getRoomFullTitle(detailTarget)}
                </h3>
                <p className="text-xs text-[#4A5B70]">
                  Set availability, detail &amp; time. Only students are notified live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Close detail editor"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveDetail} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Availability status">
                {(['free', 'occupied', 'maintenance', 'none'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDetailStatus(mode)}
                    aria-pressed={detailStatus === mode}
                    className={`min-h-[40px] rounded-lg border px-2 text-xs font-medium whitespace-nowrap ${
                      detailStatus === mode
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-white text-[#33465C]'
                    }`}
                  >
                    {mode === 'free'
                      ? 'Free'
                      : mode === 'occupied'
                        ? 'Occupied'
                        : mode === 'maintenance'
                          ? 'Maint.'
                          : 'Auto'}
                  </button>
                ))}
              </div>

              {detailStatus !== 'none' && (
                <>
                  <div>
                    <label htmlFor="alloc-detail-note" className="block text-xs font-medium text-[#0B2545]">
                      Detail / reason
                    </label>
                    <input
                      id="alloc-detail-note"
                      type="text"
                      value={detailNote}
                      onChange={(e) => setDetailNote(e.target.value)}
                      maxLength={180}
                      placeholder="e.g., Projector repair, extra lab session..."
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-[#0B2545]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="alloc-detail-start" className="block text-xs font-medium text-[#0B2545]">
                        From time
                      </label>
                      <input
                        id="alloc-detail-start"
                        type="time"
                        value={detailStart}
                        onChange={(e) => setDetailStart(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-[#0B2545]"
                      />
                    </div>
                    <div>
                      <label htmlFor="alloc-detail-until" className="block text-xs font-medium text-[#0B2545]">
                        Until time
                      </label>
                      <input
                        id="alloc-detail-until"
                        type="time"
                        value={detailUntil}
                        onChange={(e) => setDetailUntil(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-[#0B2545]"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDetailTarget(null)}
                  className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-medium text-[#33465C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyRoomId === detailTarget.id}
                  className="h-10 rounded-lg bg-[#0077B6] px-4 text-xs font-semibold text-white hover:bg-[#005F92] disabled:opacity-60"
                >
                  {busyRoomId === detailTarget.id ? 'Saving...' : 'Save & notify students'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
