import {
  AppNotification,
  BookingRequest,
  ComputedRoomAvailability,
  ComputedRoomState,
  DAYS_OF_WEEK,
  DayOfWeek,
  EquipmentIssue,
  IssueCategory,
  ParsedImportRow,
  Permission,
  PublicUser,
  RoomFilterCriteria,
  RoomRecord,
  TimetableSlot,
  UserRecord,
} from './types';

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseTimeToMinutes(time: string): number {
  const match = TIME_RE.exec(time.trim());
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isValidTimeRange(startTime: string, endTime: string): boolean {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  return start >= 0 && end > start;
}

export function timesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const a0 = parseTimeToMinutes(startA);
  const a1 = parseTimeToMinutes(endA);
  const b0 = parseTimeToMinutes(startB);
  const b1 = parseTimeToMinutes(endB);
  if (a0 < 0 || a1 <= a0 || b0 < 0 || b1 <= b0) return false;
  return a0 < b1 && b0 < a1;
}

export function isTimeInRange(current: string, start: string, end: string): boolean {
  const c = parseTimeToMinutes(current);
  const s = parseTimeToMinutes(start);
  const e = parseTimeToMinutes(end);
  if (c < 0 || s < 0 || e <= s) return false;
  return c >= s && c < e;
}

export function getDayOfWeekFromDate(dateStr: string): DayOfWeek | null {
  if (!DATE_RE.test(dateStr)) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const jsDay = date.getUTCDay(); // 0=Sun..6=Sat
  if (jsDay === 0) return null;
  return DAYS_OF_WEEK[jsDay - 1] ?? null;
}

export const CAMPUS_TIME_ZONE = 'Asia/Kolkata';
export const CAMPUS_TIME_ZONE_LABEL = 'IST';

const WEEKDAY_TO_JS_DAY: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getIstDateParts(now: Date = new Date()): {
  year: number;
  month: number;
  dayOfMonth: number;
  jsDay: number;
  hour: number;
  minute: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: CAMPUS_TIME_ZONE,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const rawHour = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    dayOfMonth: Number(get('day')),
    jsDay: WEEKDAY_TO_JS_DAY[get('weekday')] ?? 1,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(get('minute')),
  };
}

function formatIsoFromParts(year: number, month: number, dayOfMonth: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const p = getIstDateParts(now);
  return formatIsoFromParts(p.year, p.month, p.dayOfMonth);
}

export function getCurrentCampusClock(now: Date = new Date()): {
  day: DayOfWeek;
  time: string;
  date: string;
  isSunday: boolean;
} {
  const p = getIstDateParts(now);
  const isSunday = p.jsDay === 0;
  const day: DayOfWeek = isSunday ? 'Mon' : DAYS_OF_WEEK[p.jsDay - 1];
  const time = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  return { day, time, date: formatIsoFromParts(p.year, p.month, p.dayOfMonth), isSunday };
}

export function getInitialCampusSlot(now: Date = new Date()): {
  day: DayOfWeek;
  time: string;
  date: string;
  isLiveNow: boolean;
} {
  const clock = getCurrentCampusClock(now);
  const mins = parseTimeToMinutes(clock.time);
  const withinTeachingHours = !clock.isSunday && mins >= 8 * 60 + 30 && mins < 17 * 60 + 30;
  if (withinTeachingHours) {
    return { day: clock.day, time: clock.time, date: clock.date, isLiveNow: true };
  }
  const targetDay: DayOfWeek = clock.isSunday ? 'Mon' : clock.day;
  const targetDate = clock.isSunday ? getNextDateForDay('Mon', now) : clock.date;
  return { day: targetDay, time: '14:15', date: targetDate, isLiveNow: false };
}

export function getNextDateForDay(targetDay: DayOfWeek, now: Date = new Date()): string {
  const targetJsDay = DAYS_OF_WEEK.indexOf(targetDay) + 1;
  const p = getIstDateParts(now);
  let diff = targetJsDay - p.jsDay;
  if (diff < 0) diff += 7;
  const next = new Date(Date.UTC(p.year, p.month - 1, p.dayOfMonth + diff));
  return formatIsoFromParts(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

export function formatTimeDisplay(time: string): string {
  const mins = parseTimeToMinutes(time);
  if (mins < 0) return time;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function hasPermission(user: Pick<PublicUser, 'permissions' | 'active'> | null | undefined, perm: Permission): boolean {
  if (!user || !user.active) return false;
  return user.permissions.includes(perm);
}

export function sanitizeUser(user: UserRecord): PublicUser {
  const { passwordHash, ...rest } = user;
  return {
    ...rest,
    passwordSet: Boolean(passwordHash),
  };
}

export function formatOverrideTimeWindow(startTime?: string, endTime?: string): string {
  const s = startTime && TIME_RE.test(startTime.trim()) ? formatTimeDisplay(startTime.trim()) : '';
  const e = endTime && TIME_RE.test(endTime.trim()) ? formatTimeDisplay(endTime.trim()) : '';
  if (s && e) return `${s}–${e}`;
  if (e) return `until ${e}`;
  if (s) return `from ${s}`;
  return '';
}

export function canUserReceiveNotification(
  user: Pick<PublicUser, 'role' | 'id'>,
  notif: AppNotification,
): boolean {
  if (notif.targetRoles && notif.targetRoles.length > 0) {
    return notif.targetRoles.includes(user.role);
  }
  return true;
}

export function computeRoomStatus(
  room: RoomRecord,
  slots: TimetableSlot[],
  bookings: BookingRequest[],
  issues: EquipmentIssue[],
  context: { day: DayOfWeek; time: string; date: string },
): ComputedRoomAvailability {
  const { day, time, date } = context;
  const nowMin = parseTimeToMinutes(time);

  const daySlots = slots
    .filter((s) => s.roomId === room.id && s.dayOfWeek === day && s.status !== 'cancelled')
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const dayBookings = bookings
    .filter((b) => b.roomId === room.id && b.date === date)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const activeSlot = daySlots.find((s) => isTimeInRange(time, s.startTime, s.endTime)) ?? null;
  const activeBooking =
    dayBookings.find((b) => b.status === 'approved' && isTimeInRange(time, b.startTime, b.endTime)) ?? null;
  const pendingBooking =
    dayBookings.find((b) => b.status === 'pending' && isTimeInRange(time, b.startTime, b.endTime)) ?? null;

  const upcomingEvents: { label: string; startTime: string; endTime: string; kind: 'slot' | 'booking' }[] = [];
  for (const s of daySlots) {
    if (parseTimeToMinutes(s.startTime) > nowMin) {
      upcomingEvents.push({
        label: `${s.subject} (${s.division})`,
        startTime: s.startTime,
        endTime: s.endTime,
        kind: 'slot',
      });
    }
  }
  for (const b of dayBookings) {
    if (b.status === 'approved' && parseTimeToMinutes(b.startTime) > nowMin) {
      upcomingEvents.push({
        label: `${b.purpose} (${b.organizer})`,
        startTime: b.startTime,
        endTime: b.endTime,
        kind: 'booking',
      });
    }
  }
  upcomingEvents.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  const nextEvent = upcomingEvents[0] ?? null;

  const openIssues = issues.filter((i) => i.roomId === room.id && i.status !== 'resolved');

  let state: ComputedRoomState = 'free';
  let stateLabel = 'Free';
  let reason = nextEvent
    ? `Open until ${formatTimeDisplay(nextEvent.startTime)}`
    : 'Open for the rest of the day';

  // Rule: Manual override takes immediate operational precedence;
  // otherwise Occupied = Scheduled Timetable Slot OR Approved Booking Request.
  const overrideWindow = formatOverrideTimeWindow(room.overrideStartTime, room.overrideUntil);
  const appendWindow = (base: string) => (overrideWindow ? `${base} · ${overrideWindow}` : base);

  if (room.manualOverride === 'maintenance') {
    state = 'maintenance';
    stateLabel = 'Maintenance';
    const base = room.overrideNote || `Marked under maintenance${room.overrideBy ? ` by ${room.overrideBy}` : ''}`;
    reason = appendWindow(base);
  } else if (room.manualOverride === 'occupied') {
    state = 'occupied';
    stateLabel = 'Occupied';
    const base = room.overrideNote || `Marked occupied${room.overrideBy ? ` by ${room.overrideBy}` : ''}`;
    reason = appendWindow(base);
  } else if (room.manualOverride === 'free') {
    state = 'free';
    stateLabel = 'Free';
    const base = room.overrideNote || `Cleared early${room.overrideBy ? ` by ${room.overrideBy}` : ''}`;
    reason = appendWindow(base);
  } else if (activeSlot) {
    state = 'occupied';
    stateLabel = 'Occupied';
    reason = `${activeSlot.subject} · ${activeSlot.division} · until ${formatTimeDisplay(activeSlot.endTime)}`;
  } else if (activeBooking) {
    state = 'pending';
    stateLabel = 'Booked';
    reason = `${activeBooking.purpose} · ${activeBooking.organizer} · until ${formatTimeDisplay(activeBooking.endTime)}`;
  } else if (pendingBooking) {
    state = 'pending';
    stateLabel = 'Pending';
    reason = `Awaiting approval · ${pendingBooking.organizer}`;
  }

  return {
    room,
    state,
    stateLabel,
    reason,
    activeSlot,
    activeBooking,
    pendingBooking,
    nextEvent,
    openIssues,
  };
}

export function detectSlotConflict(
  candidate: {
    id?: string;
    roomId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
  },
  existingSlots: TimetableSlot[],
): TimetableSlot | null {
  for (const slot of existingSlots) {
    if (candidate.id && slot.id === candidate.id) continue;
    if (slot.status === 'cancelled') continue;
    if (slot.roomId !== candidate.roomId || slot.dayOfWeek !== candidate.dayOfWeek) continue;
    if (timesOverlap(candidate.startTime, candidate.endTime, slot.startTime, slot.endTime)) {
      return slot;
    }
  }
  return null;
}

export function detectBookingConflict(
  candidate: {
    id?: string;
    roomId: string;
    date: string;
    startTime: string;
    endTime: string;
  },
  slots: TimetableSlot[],
  bookings: BookingRequest[],
): { kind: 'slot' | 'booking'; summary: string } | null {
  const day = getDayOfWeekFromDate(candidate.date);
  if (day) {
    const slotConflict = detectSlotConflict(
      {
        roomId: candidate.roomId,
        dayOfWeek: day,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
      },
      slots,
    );
    if (slotConflict) {
      return {
        kind: 'slot',
        summary: `Conflicts with ${slotConflict.subject} (${slotConflict.division}, ${slotConflict.startTime}–${slotConflict.endTime})`,
      };
    }
  }

  for (const booking of bookings) {
    if (candidate.id && booking.id === candidate.id) continue;
    if (booking.status !== 'approved') continue;
    if (booking.roomId !== candidate.roomId || booking.date !== candidate.date) continue;
    if (timesOverlap(candidate.startTime, candidate.endTime, booking.startTime, booking.endTime)) {
      return {
        kind: 'booking',
        summary: `Conflicts with approved booking "${booking.purpose}" (${booking.startTime}–${booking.endTime})`,
      };
    }
  }

  return null;
}

export function findMatchingOpenIssue(
  issues: EquipmentIssue[],
  roomId: string,
  category: IssueCategory,
): EquipmentIssue | null {
  return (
    issues.find(
      (issue) =>
        issue.roomId === roomId &&
        issue.category === category &&
        issue.status !== 'resolved',
    ) ?? null
  );
}

export function mergeIssueReport(
  existing: EquipmentIssue,
  reporterName: string,
  description: string,
  nowIso: string,
): EquipmentIssue {
  const trimmedDesc = description.trim();
  const reporters = existing.reporters.includes(reporterName)
    ? existing.reporters
    : [...existing.reporters, reporterName];
  const combinedDescription =
    trimmedDesc && !existing.description.toLowerCase().includes(trimmedDesc.toLowerCase())
      ? `${existing.description} | Additional note: ${trimmedDesc}`
      : existing.description;

  return {
    ...existing,
    description: combinedDescription.slice(0, 600),
    reportCount: existing.reportCount + 1,
    reporters,
    updatedAt: nowIso,
  };
}

export function filterRooms(
  items: ComputedRoomAvailability[],
  criteria: RoomFilterCriteria,
): ComputedRoomAvailability[] {
  const q = criteria.query.trim().toLowerCase();
  return items.filter((item) => {
    if (criteria.floor !== 'all' && item.room.floor !== criteria.floor) return false;
    if (criteria.freeOnly && item.state !== 'free') return false;
    if (criteria.state !== 'all' && item.state !== criteria.state) return false;
    if (criteria.category !== 'all' && item.room.category !== criteria.category) return false;
    if (criteria.minCapacity > 0 && item.room.capacity < criteria.minCapacity) return false;
    if (criteria.amenity && !item.room.amenities.includes(criteria.amenity)) return false;
    if (criteria.hideWithIssues && item.openIssues.length > 0) return false;
    if (q) {
      const haystack = [
        item.room.roomNumber,
        item.room.name,
        item.reason,
        item.stateLabel,
        item.activeSlot?.facultyName ?? '',
        item.activeSlot?.subject ?? '',
        item.activeSlot?.division ?? '',
        item.room.amenities.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function normalizeDay(raw: string): DayOfWeek | null {
  const cleaned = raw.trim().toLowerCase().replace(/\./g, '');
  const map: Record<string, DayOfWeek> = {
    mon: 'Mon',
    monday: 'Mon',
    tue: 'Tue',
    tues: 'Tue',
    tuesday: 'Tue',
    wed: 'Wed',
    weds: 'Wed',
    wednesday: 'Wed',
    thu: 'Thu',
    thur: 'Thu',
    thurs: 'Thu',
    thursday: 'Thu',
    fri: 'Fri',
    friday: 'Fri',
    sat: 'Sat',
    saturday: 'Sat',
  };
  return map[cleaned] ?? null;
}

function normalizeClockTime(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  const match = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/.exec(cleaned);
  if (!match) return '';
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3];
  if (minutes > 59 || hours > 23) return '';
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function matchRoomByToken(rawRoom: string, rooms: RoomRecord[]): RoomRecord | null {
  const norm = rawRoom.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!norm) return null;
  const exact = rooms.find(
    (r) =>
      r.roomNumber.toLowerCase() === norm ||
      r.name.toLowerCase() === norm ||
      r.id.toLowerCase() === norm ||
      `${r.roomNumber} ${r.name}`.toLowerCase() === norm,
  );
  if (exact) return exact;
  const stripped = norm.replace(/^(room|rm|cr|classroom)\s+/i, '');
  return (
    rooms.find(
      (r) =>
        r.roomNumber.toLowerCase() === stripped ||
        r.name.toLowerCase().replace(/\s+/g, '') === stripped.replace(/\s+/g, ''),
    ) ?? null
  );
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseTimetableInput(
  rawText: string,
  rooms: RoomRecord[],
  existingSlots: TimetableSlot[],
): ParsedImportRow[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l, idx) => ({ text: l.trim(), lineNumber: idx + 1 }))
    .filter((l) => l.text.length > 0 && !l.text.startsWith('#'));

  if (lines.length === 0) return [];

  const rows: ParsedImportRow[] = [];
  const acceptedSoFar: TimetableSlot[] = [...existingSlots];

  // Detect CSV header row
  const firstCells = splitCsvLine(lines[0].text).map((c) => c.toLowerCase());
  const isCsv = lines[0].text.includes(',');
  const hasHeader =
    isCsv &&
    firstCells.some((c) => c.includes('room')) &&
    firstCells.some((c) => c.includes('day') || c.includes('start') || c.includes('subject'));

  const dataLines = hasHeader ? lines.slice(1) : lines;

  // Map column positions if header present
  let colMap = {
    room: 0,
    day: 1,
    start: 2,
    end: 3,
    subject: 4,
    division: 5,
    faculty: 6,
  };
  if (hasHeader) {
    const findCol = (keys: string[], fallback: number) => {
      const idx = firstCells.findIndex((c) => keys.some((k) => c.includes(k)));
      return idx >= 0 ? idx : fallback;
    };
    colMap = {
      room: findCol(['room', 'lab'], 0),
      day: findCol(['day'], 1),
      start: findCol(['start'], 2),
      end: findCol(['end'], 3),
      subject: findCol(['subject', 'course', 'title'], 4),
      division: findCol(['div', 'batch', 'class', 'section'], 5),
      faculty: findCol(['faculty', 'prof', 'teacher', 'instructor'], 6),
    };
  }

  for (const { text, lineNumber } of dataLines) {
    let rawRoom = '';
    let rawDay = '';
    let rawStart = '';
    let rawEnd = '';
    let subject = '';
    let division = '';
    let facultyName = '';

    if (text.includes(',')) {
      const cells = splitCsvLine(text);
      rawRoom = cells[colMap.room] ?? '';
      rawDay = cells[colMap.day] ?? '';
      rawStart = cells[colMap.start] ?? '';
      rawEnd = cells[colMap.end] ?? '';
      subject = cells[colMap.subject] ?? '';
      division = cells[colMap.division] ?? '';
      facultyName = cells[colMap.faculty] ?? '';
    } else {
      // Unstructured text/PDF-extracted line pattern:
      // e.g. "Mon 10:00-11:00 | Room 104 | Data Structures | SE Comps A | Prof. Kulkarni"
      const parts = text.split(/[|;\t]+/).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 3) {
        const dayTimeMatch = /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\b\s+(\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*[-–to]+\s*(\d{1,2}:\d{2}(?:\s*[ap]m)?)/i.exec(
          parts[0],
        );
        if (dayTimeMatch) {
          rawDay = dayTimeMatch[1];
          rawStart = dayTimeMatch[2];
          rawEnd = dayTimeMatch[3];
          rawRoom = parts[1] ?? '';
          subject = parts[2] ?? '';
          division = parts[3] ?? 'General';
          facultyName = parts[4] ?? 'TBA';
        } else {
          rawRoom = parts[0] ?? '';
          rawDay = parts[1] ?? '';
          const timeRange = /(\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*[-–to]+\s*(\d{1,2}:\d{2}(?:\s*[ap]m)?)/i.exec(
            parts[2] ?? '',
          );
          if (timeRange) {
            rawStart = timeRange[1];
            rawEnd = timeRange[2];
            subject = parts[3] ?? '';
            division = parts[4] ?? 'General';
            facultyName = parts[5] ?? 'TBA';
          } else {
            rawStart = parts[2] ?? '';
            rawEnd = parts[3] ?? '';
            subject = parts[4] ?? '';
            division = parts[5] ?? 'General';
            facultyName = parts[6] ?? 'TBA';
          }
        }
      } else {
        const inlineMatch = /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\b.*?(\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*[-–]\s*(\d{1,2}:\d{2}(?:\s*[ap]m)?).*?\b(10\d|11\d|12[01]|CC[12](?:\s*Lab)?|Lab\s*[1-4]|Chemistry\s*Lab|Language\s*Lab|Physics\s*Lab\s*[12]|Electrical\s*Lab|Electronics\s*Lab\s*[1-3]|Gen\s*AI\s*Lab|20[1-6]|30[1-3]|40[1-7])\b/i.exec(
          text,
        );
        if (inlineMatch) {
          rawDay = inlineMatch[1];
          rawStart = inlineMatch[2];
          rawEnd = inlineMatch[3];
          rawRoom = inlineMatch[4];
          subject = text
            .replace(inlineMatch[1], '')
            .replace(inlineMatch[2], '')
            .replace(inlineMatch[3], '')
            .replace(inlineMatch[4], '')
            .replace(/[-–:]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim() || 'Scheduled Session';
          division = 'General';
          facultyName = 'TBA';
        }
      }
    }

    const matchedRoom = matchRoomByToken(rawRoom, rooms);
    const dayOfWeek = normalizeDay(rawDay);
    const startTime = normalizeClockTime(rawStart);
    const endTime = normalizeClockTime(rawEnd);

    let error: string | null = null;
    if (!matchedRoom) error = `Unknown room "${rawRoom || 'missing'}"`;
    else if (!dayOfWeek) error = `Invalid day "${rawDay || 'missing'}"`;
    else if (!isValidTimeRange(startTime, endTime)) error = `Invalid time range "${rawStart}–${rawEnd}"`;
    else if (!subject.trim()) error = 'Missing subject title';

    let conflict: string | null = null;
    if (!error && matchedRoom && dayOfWeek) {
      const existing = detectSlotConflict(
        { roomId: matchedRoom.id, dayOfWeek, startTime, endTime },
        acceptedSoFar,
      );
      if (existing) {
        conflict = `Overlaps ${existing.subject} (${existing.startTime}–${existing.endTime})`;
      } else {
        acceptedSoFar.push({
          id: `preview-${lineNumber}`,
          roomId: matchedRoom.id,
          dayOfWeek,
          startTime,
          endTime,
          subject: subject.trim(),
          division: division.trim() || 'General',
          facultyId: 'import',
          facultyName: facultyName.trim() || 'TBA',
          status: 'scheduled',
        });
      }
    }

    rows.push({
      lineNumber,
      rawRoom,
      roomId: matchedRoom?.id ?? null,
      roomLabel: matchedRoom ? `${matchedRoom.roomNumber} · ${matchedRoom.name}` : rawRoom,
      dayOfWeek,
      startTime,
      endTime,
      subject: subject.trim(),
      division: division.trim() || 'General',
      facultyName: facultyName.trim() || 'TBA',
      valid: !error && !conflict,
      error,
      conflict,
    });
  }

  return rows;
}

export function validateEmailPasswordCredentials(input: {
  email: string;
  password: string;
  mode: 'signin' | 'signup';
  confirmPassword?: string;
}): { valid: boolean; error: string | null; email: string } {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email && !password) {
    return { valid: false, error: 'Please enter both your email and password.', email };
  }
  if (!email) {
    return { valid: false, error: 'Please enter your email address.', email };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Incorrect email. Please enter a valid email address.', email };
  }
  if (!password) {
    return { valid: false, error: 'Please enter your password.', email };
  }
  if (input.mode === 'signup') {
    if (password.length < 6) {
      return { valid: false, error: 'Password must be at least 6 characters long.', email };
    }
    if (input.confirmPassword !== undefined && input.confirmPassword !== password) {
      return { valid: false, error: 'Passwords do not match. Please try again.', email };
    }
  }
  return { valid: true, error: null, email };
}

