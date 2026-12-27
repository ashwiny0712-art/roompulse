import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  computeRoomStatus,
  filterRooms,
  formatTimeDisplay,
  getCurrentCampusClock,
  getNextDateForDay,
  getTodayIsoDate,
} from '../../shared/logic';
import {
  BookingRequest,
  ComputedRoomAvailability,
  DAYS_OF_WEEK,
  DayOfWeek,
  EquipmentIssue,
  ROOM_CATEGORY_LABELS,
  RoomCategory,
  RoomFilterCriteria,
  RoomRecord,
  TimetableSlot,
} from '../../shared/types';
import {
  getFloorLabel,
  getFloorSubtitle,
  getRoomDisplayTitle,
  getStatusStyles,
} from '../lib/format';

interface FloorGridViewProps {
  rooms: RoomRecord[];
  slots: TimetableSlot[];
  bookings: BookingRequest[];
  issues: EquipmentIssue[];
  selectedDay: DayOfWeek;
  selectedTime: string;
  onChangeDayTime: (day: DayOfWeek, time: string) => void;
  onSelectRoom: (roomId: string) => void;
  canEditAvailability: boolean;
  isStudent?: boolean;
}

const AMENITY_OPTIONS = [
  'Projector',
  'AC',
  'Wi-Fi',
  'Workstations',
  'GPU Workstations',
  'Smart Board',
  'Oscilloscopes',
];

const DEFAULT_FILTERS: RoomFilterCriteria = {
  floor: 1,
  freeOnly: false,
  state: 'all',
  category: 'all',
  minCapacity: 0,
  amenity: '',
  query: '',
  hideWithIssues: false,
};

export const FloorGridView: React.FC<FloorGridViewProps> = ({
  rooms,
  slots,
  bookings,
  issues,
  selectedDay,
  selectedTime,
  onChangeDayTime,
  onSelectRoom,
  canEditAvailability,
  isStudent = false,
}) => {
  const [filters, setFilters] = useState<RoomFilterCriteria>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const selectedDate = useMemo(() => {
    const todayClock = getCurrentCampusClock();
    if (selectedDay === todayClock.day) return getTodayIsoDate();
    return getNextDateForDay(selectedDay);
  }, [selectedDay]);

  const computedRooms = useMemo<ComputedRoomAvailability[]>(() => {
    return rooms.map((room) =>
      computeRoomStatus(room, slots, bookings, issues, {
        day: selectedDay,
        time: selectedTime,
        date: selectedDate,
      }),
    );
  }, [rooms, slots, bookings, issues, selectedDay, selectedTime, selectedDate]);

  const campusCounts = useMemo(() => {
    let free = 0;
    let occupied = 0;
    let pending = 0;
    let flagged = 0;
    const byFloor: Record<1 | 2 | 3 | 4, { total: number; free: number }> = {
      1: { total: 0, free: 0 },
      2: { total: 0, free: 0 },
      3: { total: 0, free: 0 },
      4: { total: 0, free: 0 },
    };
    for (const item of computedRooms) {
      byFloor[item.room.floor].total += 1;
      if (item.state === 'free') {
        free += 1;
        byFloor[item.room.floor].free += 1;
      } else if (item.state === 'occupied') {
        occupied += 1;
      } else {
        pending += 1;
      }
      if (item.openIssues.length > 0) flagged += 1;
    }
    return { total: computedRooms.length, free, occupied, pending, flagged, byFloor };
  }, [computedRooms]);

  const filteredRooms = useMemo(() => filterRooms(computedRooms, filters), [computedRooms, filters]);

  const activeAdvancedCount =
    (filters.state !== 'all' ? 1 : 0) +
    (filters.category !== 'all' ? 1 : 0) +
    (filters.minCapacity > 0 ? 1 : 0) +
    (filters.amenity ? 1 : 0) +
    (filters.hideWithIssues ? 1 : 0);

  const handleResetToLive = () => {
    const clock = getCurrentCampusClock();
    onChangeDayTime(clock.day, clock.time);
  };

  const handleClearFilters = () => {
    setFilters({ ...DEFAULT_FILTERS, floor: 'all' });
  };

  // Group by floor when showing "all" or "Free Right Now" across campus
  const groupedFloors = useMemo(() => {
    const floorsToShow: Array<1 | 2 | 3 | 4> =
      filters.floor === 'all' ? [1, 2, 3, 4] : [filters.floor];
    return floorsToShow
      .map((f) => ({
        floor: f,
        items: filteredRooms.filter((r) => r.room.floor === f),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredRooms, filters.floor]);

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip — centered hairline-divided tabular figures */}
      <section
        className={`mx-auto grid w-full max-w-4xl divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white text-center sm:divide-x sm:divide-y-0 ${
          isStudent ? 'grid-cols-3 divide-y-0 divide-x' : 'grid-cols-2 sm:grid-cols-4'
        }`}
        aria-label="Campus room counts"
      >
        <div className="p-4">
          <div className="text-xs font-medium text-[#4A5B70]">Available</div>
          <div
            className="mt-1 text-2xl font-semibold tabular-nums text-[#15803D]"
            data-testid="kpi-free-count"
          >
            {campusCounts.free}
            <span className="ml-1.5 text-sm font-normal text-[#4A5B70]">
              / {campusCounts.total}
            </span>
          </div>
        </div>
        <div className={`p-4 ${isStudent ? '' : 'border-l border-slate-200 sm:border-l-0'}`}>
          <div className="text-xs font-medium text-[#4A5B70]">Occupied</div>
          <div
            className="mt-1 text-2xl font-semibold tabular-nums text-[#B91C1C]"
            data-testid="kpi-occupied-count"
          >
            {campusCounts.occupied}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-[#4A5B70]">
            {isStudent ? 'Booked' : 'Booked & maint.'}
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-[#B45309]">
            {campusCounts.pending}
          </div>
        </div>
        {!isStudent && (
          <div className="p-4 border-l border-slate-200 sm:border-l-0">
            <div className="text-xs font-medium text-[#4A5B70]">Health flags</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-[#0B2545]">
              {campusCounts.flagged}
            </div>
          </div>
        )}
      </section>

      {/* Floor Switcher + Available Right Now Quick Tab */}
      <div className="flex flex-col items-center gap-3">
        <div
          className="flex flex-wrap items-center justify-center gap-1.5"
          role="tablist"
          aria-label="Campus floors"
        >
          {([1, 2, 3, 4] as const).map((floor) => {
            const active = !filters.freeOnly && filters.floor === floor;
            const info = campusCounts.byFloor[floor];
            return (
              <button
                key={floor}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilters((f) => ({ ...f, floor, freeOnly: false }))}
                className={`min-h-[40px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#0B2545] bg-[#0B2545] text-white'
                    : 'border-slate-200 bg-white text-[#33465C] hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {getFloorLabel(floor)}{' '}
                <span
                  className={`ml-1 font-mono text-xs tabular-nums ${
                    active ? 'text-sky-200' : 'text-[#15803D]'
                  }`}
                >
                  {info.free}/{info.total}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={!filters.freeOnly && filters.floor === 'all'}
            onClick={() => setFilters((f) => ({ ...f, floor: 'all', freeOnly: false }))}
            className={`min-h-[40px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              !filters.freeOnly && filters.floor === 'all'
                ? 'border-[#0B2545] bg-[#0B2545] text-white'
                : 'border-slate-200 bg-white text-[#33465C] hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            All Floors
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={filters.freeOnly}
            onClick={() =>
              setFilters((f) => ({
                ...f,
                freeOnly: !f.freeOnly,
                floor: !f.freeOnly ? 'all' : f.floor,
                state: 'all',
              }))
            }
            className={`min-h-[40px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              filters.freeOnly
                ? 'border-[#15803D] bg-[#15803D] text-white'
                : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:border-[#4ADE80]'
            }`}
          >
            Available Now{' '}
            <span className="ml-1 font-mono text-xs tabular-nums">{campusCounts.free}</span>
          </button>
        </div>

        {/* Day & Time Slot Picker */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 h-10">
            <Clock className="h-3.5 w-3.5 text-[#4A5B70]" aria-hidden="true" />
            <label htmlFor="grid-day" className="sr-only">
              Select day of week
            </label>
            <select
              id="grid-day"
              value={selectedDay}
              onChange={(e) => onChangeDayTime(e.target.value as DayOfWeek, selectedTime)}
              className="bg-transparent text-xs font-medium text-[#0B2545] focus:outline-none"
            >
              {DAYS_OF_WEEK.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <label htmlFor="grid-time" className="sr-only">
              Select time
            </label>
            <input
              id="grid-time"
              type="time"
              value={selectedTime}
              onChange={(e) => onChangeDayTime(selectedDay, e.target.value)}
              className="bg-transparent text-xs font-mono tabular-nums font-medium text-[#0B2545] focus:outline-none"
            />
            <span className="text-[10px] font-semibold tracking-wide text-[#0077B6]">IST</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeDayTime(selectedDay, '14:15')}
            className={`inline-flex h-10 items-center rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
              selectedTime === '14:15'
                ? 'border-[#0077B6] bg-[#F4F7FB] text-[#0077B6]'
                : 'border-slate-200 bg-white text-[#33465C] hover:bg-slate-50'
            }`}
          >
            Peak 2:15 PM
          </button>
          <button
            type="button"
            onClick={handleResetToLive}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#33465C] hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live IST</span>
          </button>
        </div>
      </div>

      {/* Search & Smart Filters Toolbar */}
      <div className="mx-auto w-full max-w-3xl space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="room-search" className="sr-only">
              Search rooms, labs, subjects, or faculty
            </label>
            <input
              id="room-search"
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Search room 101, Gen AI Lab, CC1, subject, or faculty..."
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm text-[#0B2545] placeholder:text-slate-400 focus:border-[#0077B6] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={`inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              showFilters || activeAdvancedCount > 0
                ? 'border-[#0077B6] bg-[#F4F7FB] text-[#0077B6]'
                : 'border-slate-200 bg-white text-[#33465C] hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Filters</span>
            {activeAdvancedCount > 0 && (
              <span className="font-mono text-xs tabular-nums font-semibold">
                ({activeAdvancedCount})
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="filter-state" className="block text-xs font-medium text-[#4A5B70]">
                Status
              </label>
              <select
                id="filter-state"
                value={filters.state}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    state: e.target.value as RoomFilterCriteria['state'],
                    freeOnly: e.target.value === 'free' ? f.freeOnly : false,
                  }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
              >
                <option value="all">All statuses</option>
                <option value="free">Available</option>
                <option value="occupied">Occupied</option>
                <option value="pending">Booked</option>
                {!isStudent && <option value="maintenance">Maintenance</option>}
              </select>
            </div>

            <div>
              <label htmlFor="filter-cat" className="block text-xs font-medium text-[#4A5B70]">
                Room or lab type
              </label>
              <select
                id="filter-cat"
                value={filters.category}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, category: e.target.value as 'all' | RoomCategory }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
              >
                <option value="all">All types</option>
                {(Object.keys(ROOM_CATEGORY_LABELS) as RoomCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {ROOM_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-cap" className="block text-xs font-medium text-[#4A5B70]">
                Minimum capacity
              </label>
              <select
                id="filter-cap"
                value={filters.minCapacity}
                onChange={(e) => setFilters((f) => ({ ...f, minCapacity: Number(e.target.value) }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
              >
                <option value={0}>Any capacity</option>
                <option value={30}>30+ seats</option>
                <option value={40}>40+ seats</option>
                <option value={60}>60+ seats</option>
                <option value={70}>70+ seats</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-amenity" className="block text-xs font-medium text-[#4A5B70]">
                Equipment / Amenity
              </label>
              <select
                id="filter-amenity"
                value={filters.amenity}
                onChange={(e) => setFilters((f) => ({ ...f, amenity: e.target.value }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
              >
                <option value="">Any amenity</option>
                {AMENITY_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end gap-2 pt-1">
              {!isStudent && (
                <label className="flex min-h-[36px] items-center justify-center gap-2 text-xs font-medium text-[#0B2545] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.hideWithIssues}
                    onChange={(e) => setFilters((f) => ({ ...f, hideWithIssues: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#0077B6] focus:ring-[#0077B6]"
                  />
                  <span>Hide flagged rooms</span>
                </label>
              )}
              <button
                type="button"
                onClick={handleClearFilters}
                className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-[#33465C] hover:bg-slate-50 whitespace-nowrap"
              >
                Reset filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floor Legend Line */}
      <div className="flex flex-col items-center justify-center gap-1.5 text-center text-xs text-[#4A5B70]">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span className="font-medium text-[#15803D]">Green · Available</span>
          <span className="font-medium text-[#B91C1C]">Red · Occupied</span>
          <span className="font-medium text-[#B45309]">
            {isStudent ? 'Amber · Booked' : 'Amber · Booked / Maintenance'}
          </span>
        </div>
        <span>
          Showing <strong className="font-mono tabular-nums text-[#0B2545]">{filteredRooms.length}</strong>{' '}
          {filteredRooms.length === 1 ? 'room' : 'rooms'} · {selectedDay}{' '}
          {formatTimeDisplay(selectedTime)} IST
          {canEditAvailability ? ' · Tap any room to update status' : ' · Tap any room to view details'}
        </span>
      </div>

      {/* Room Grid */}
      {groupedFloors.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <Filter className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 font-sans text-base font-semibold text-[#0B2545]">
            No rooms match your current filters
          </h2>
          <p className="mt-1 max-w-sm text-sm text-[#4A5B70]">
            Try switching floors, picking a different time slot, or clearing your search query.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="mt-4 h-10 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white hover:bg-[#133661] whitespace-nowrap"
          >
            Show all rooms
          </button>
        </div>
      ) : (
        <div className="space-y-7">
          {groupedFloors.map(({ floor, items }) => (
            <section key={floor} aria-labelledby={`floor-heading-${floor}`}>
              <div className="mb-3 flex flex-col items-center justify-center text-center">
                <h2
                  id={`floor-heading-${floor}`}
                  className="font-display text-lg font-semibold text-[#0B2545]"
                >
                  {getFloorLabel(floor)}
                </h2>
                <p className="text-xs text-[#4A5B70]">
                  {getFloorSubtitle(floor)} ·{' '}
                  <span className="font-mono tabular-nums font-medium text-[#15803D]">
                    {campusCounts.byFloor[floor].free} available
                  </span>{' '}
                  <span className="font-mono tabular-nums">
                    of {campusCounts.byFloor[floor].total}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {items.map((item) => {
                  const style = getStatusStyles(item.state);
                  const isClassroom = item.room.category === 'classroom';
                  const title = getRoomDisplayTitle(item.room);
                  const displayStateLabel = item.state === 'free' ? 'Available' : item.stateLabel;
                  return (
                    <button
                      key={item.room.id}
                      type="button"
                      data-testid={`room-card-${item.room.id}`}
                      onClick={() => onSelectRoom(item.room.id)}
                      className={`group flex min-h-[132px] flex-col items-center justify-between rounded-xl border p-3.5 text-center transition-colors ${style.surface} ${style.border} ${style.hoverBorder}`}
                    >
                      <div className="flex w-full flex-col items-center">
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${style.text}`}
                        >
                          {displayStateLabel}
                        </span>
                        <span
                          className={`mt-1 font-semibold text-[#0B2545] leading-tight ${
                            isClassroom ? 'font-mono text-xl tabular-nums' : 'text-[15px]'
                          }`}
                        >
                          {title}
                        </span>

                        <div className="mt-1 text-[11px] text-[#4A5B70] flex items-center justify-center gap-1.5 flex-wrap">
                          <span>{isClassroom ? 'Classroom' : item.room.roomNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {item.room.capacity}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 w-full pt-2 border-t border-black/5">
                        <p className="text-[11px] leading-snug text-[#33465C] line-clamp-2">
                          {item.reason}
                        </p>
                        {!isStudent && item.openIssues.length > 0 && (
                          <div className="mt-1.5 flex items-center justify-center gap-1 text-[11px] font-medium text-[#B45309]">
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {item.openIssues.map((i) => i.category).join(', ')} flagged
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
