import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserReceiveNotification,
  computeRoomStatus,
  detectBookingConflict,
  detectSlotConflict,
  filterRooms,
  findMatchingOpenIssue,
  formatOverrideTimeWindow,
  getInitialCampusSlot,
  mergeIssueReport,
  parseTimetableInput,
  sanitizeUser,
  timesOverlap,
  validateEmailPasswordCredentials,
} from './logic';
import { AppNotification, BookingRequest, EquipmentIssue, RoomRecord, TimetableSlot, UserRecord } from './types';

const sampleRooms: RoomRecord[] = [
  {
    id: 'room-101',
    roomNumber: '101',
    name: 'Classroom 101',
    floor: 1,
    category: 'classroom',
    capacity: 60,
    amenities: ['Projector', 'AC', 'Wi-Fi'],
    manualOverride: 'none',
    overrideNote: '',
    overrideStartTime: '',
    overrideUntil: '',
    overrideBy: '',
    overrideUpdatedAt: null,
  },
  {
    id: 'room-cc1',
    roomNumber: '201',
    name: 'CC1 Lab',
    floor: 2,
    category: 'computer_lab',
    capacity: 40,
    amenities: ['AC', 'Wi-Fi', 'Workstations'],
    manualOverride: 'none',
    overrideNote: '',
    overrideStartTime: '',
    overrideUntil: '',
    overrideBy: '',
    overrideUpdatedAt: null,
  },
  {
    id: 'room-chem',
    roomNumber: '301',
    name: 'Chemistry Lab',
    floor: 3,
    category: 'science_lab',
    capacity: 30,
    amenities: ['Lab Benches', 'Fume Hood'],
    manualOverride: 'maintenance',
    overrideNote: 'AC compressor inspection',
    overrideStartTime: '13:00',
    overrideUntil: '16:00',
    overrideBy: 'R. Nair',
    overrideUpdatedAt: '2026-12-25T10:00:00Z',
  },
];

const sampleSlots: TimetableSlot[] = [
  {
    id: 'slot-1',
    roomId: 'room-101',
    dayOfWeek: 'Fri',
    startTime: '14:00',
    endTime: '15:00',
    subject: 'Data Structures',
    division: 'SE Comps A',
    facultyId: 'u-fac-1',
    facultyName: 'Prof. Kulkarni',
    status: 'scheduled',
  },
  {
    id: 'slot-cancelled',
    roomId: 'room-cc1',
    dayOfWeek: 'Fri',
    startTime: '14:00',
    endTime: '16:00',
    subject: 'Web Tech Lab',
    division: 'TE IT B',
    facultyId: 'u-fac-2',
    facultyName: 'Prof. Deshmukh',
    status: 'cancelled',
  },
];

const sampleBookings: BookingRequest[] = [
  {
    id: 'bk-1',
    roomId: 'room-cc1',
    date: '2026-12-25',
    startTime: '14:00',
    endTime: '15:30',
    purpose: 'CodeCell Workshop',
    organizer: 'TSEC CodeCell',
    requestedById: 'u-com-1',
    requestedByName: 'Riya Shah',
    status: 'approved',
    approvedBy: 'Prof. Kulkarni',
    decisionNote: 'Approved for workshop',
    createdAt: '2026-12-24T09:00:00Z',
  },
  {
    id: 'bk-pending',
    roomId: 'room-101',
    date: '2026-12-25',
    startTime: '16:00',
    endTime: '17:00',
    purpose: 'Debate Prep',
    organizer: 'Literary Club',
    requestedById: 'u-com-1',
    requestedByName: 'Riya Shah',
    status: 'pending',
    approvedBy: null,
    decisionNote: '',
    createdAt: '2026-12-24T10:00:00Z',
  },
];

test('timesOverlap detects overlaps and ignores adjacent boundaries', () => {
  assert.equal(timesOverlap('10:00', '11:00', '10:30', '11:30'), true);
  assert.equal(timesOverlap('10:00', '11:00', '11:00', '12:00'), false);
  assert.equal(timesOverlap('14:00', '16:00', '14:30', '15:00'), true);
});

test('computeRoomStatus reflects scheduled slots, approved bookings, and manual overrides', () => {
  const ctx = { day: 'Fri' as const, time: '14:15', date: '2026-12-25' };

  const r101 = computeRoomStatus(sampleRooms[0], sampleSlots, sampleBookings, [], ctx);
  assert.equal(r101.state, 'occupied');
  assert.equal(r101.stateLabel, 'Occupied');

  // Cancelled slot should not occupy, so approved booking marks it Booked (pending/amber)
  const rCc1 = computeRoomStatus(sampleRooms[1], sampleSlots, sampleBookings, [], ctx);
  assert.equal(rCc1.state, 'pending');
  assert.equal(rCc1.stateLabel, 'Booked');

  // Manual maintenance override takes precedence
  const rChem = computeRoomStatus(sampleRooms[2], sampleSlots, sampleBookings, [], ctx);
  assert.equal(rChem.state, 'maintenance');
  assert.match(rChem.reason, /AC compressor/);

  // Manual free override clears an otherwise scheduled room
  const clearedRoom: RoomRecord = { ...sampleRooms[0], manualOverride: 'free', overrideNote: 'Ended early' };
  const rCleared = computeRoomStatus(clearedRoom, sampleSlots, sampleBookings, [], ctx);
  assert.equal(rCleared.state, 'free');
  assert.equal(rCleared.reason, 'Ended early');
});

test('conflict engine blocks overlapping lectures and approved bookings but allows cancelled slots', () => {
  const lectureHit = detectBookingConflict(
    { roomId: 'room-101', date: '2026-12-25', startTime: '14:30', endTime: '15:30' },
    sampleSlots,
    sampleBookings,
  );
  assert.ok(lectureHit);
  assert.equal(lectureHit.kind, 'slot');

  const bookingHit = detectBookingConflict(
    { roomId: 'room-cc1', date: '2026-12-25', startTime: '14:30', endTime: '15:00' },
    sampleSlots,
    sampleBookings,
  );
  assert.ok(bookingHit);
  assert.equal(bookingHit.kind, 'booking');

  // Cancelled slot at 15:30-16:00 has no approved booking overlap
  const clear = detectSlotConflict(
    { roomId: 'room-cc1', dayOfWeek: 'Fri', startTime: '14:00', endTime: '15:00' },
    sampleSlots,
  );
  assert.equal(clear, null);
});

test('issue auto-triage clusters duplicate open reports by room and category', () => {
  const issues: EquipmentIssue[] = [
    {
      id: 'iss-1',
      roomId: 'room-cc1',
      category: 'AC',
      description: 'Not cooling properly',
      status: 'open',
      reportCount: 1,
      reporters: ['Riya Shah'],
      reportedById: 'u-com-1',
      reportedByName: 'Riya Shah',
      createdAt: '2026-12-25T09:00:00Z',
      updatedAt: '2026-12-25T09:00:00Z',
      resolvedAt: null,
    },
  ];
  const match = findMatchingOpenIssue(issues, 'room-cc1', 'AC');
  assert.ok(match);
  const merged = mergeIssueReport(match, 'Prof. Kulkarni', 'Thermostat stuck at 29C', '2026-12-25T10:00:00Z');
  assert.equal(merged.reportCount, 2);
  assert.deepEqual(merged.reporters, ['Riya Shah', 'Prof. Kulkarni']);
  assert.match(merged.description, /Thermostat stuck/);
});

test('parseTimetableInput parses CSV headers, text lines, detects unknown rooms and intra-file conflicts', () => {
  const csv = [
    'room,day,start_time,end_time,subject,division,faculty',
    '101,Mon,09:00,10:00,Algorithms,SE Comps A,Prof. Kulkarni',
    '101,Mon,09:30,10:30,Overlap Test,SE Comps B,Prof. Mehta',
    'CC1 Lab,Fri,16:00,17:00,Cloud Lab,TE IT A,Prof. Deshmukh',
    '999,Tue,10:00,11:00,Unknown Room,FE A,Prof. Rao',
  ].join('\n');

  const parsed = parseTimetableInput(csv, sampleRooms, sampleSlots);
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].valid, true);
  assert.equal(parsed[1].valid, false);
  assert.ok(parsed[1].conflict);
  assert.equal(parsed[2].valid, true);
  assert.equal(parsed[2].roomId, 'room-cc1');
  assert.equal(parsed[3].valid, false);
  assert.ok(parsed[3].error);
});

test('filterRooms combines floor, freeOnly, amenity, capacity, and search query', () => {
  const ctx = { day: 'Fri' as const, time: '14:15', date: '2026-12-25' };
  const computed = [
    computeRoomStatus({ ...sampleRooms[0], manualOverride: 'free' }, sampleSlots, sampleBookings, [], ctx),
    computeRoomStatus(sampleRooms[1], sampleSlots, sampleBookings, [], ctx),
  ];

  const onlyFreeProjector = filterRooms(computed, {
    floor: 1,
    freeOnly: true,
    state: 'all',
    category: 'all',
    minCapacity: 50,
    amenity: 'Projector',
    query: '101',
    hideWithIssues: false,
  });
  assert.equal(onlyFreeProjector.length, 1);
  assert.equal(onlyFreeProjector[0].room.id, 'room-101');
});

test('getInitialCampusSlot uses live IST time during teaching hours and 14:15 IST after hours', () => {
  // 2026-12-25T05:00:00Z = Friday 10:30 AM IST -> live
  const fridayMorningIst = new Date('2026-12-25T05:00:00Z');
  const live = getInitialCampusSlot(fridayMorningIst);
  assert.equal(live.isLiveNow, true);
  assert.equal(live.day, 'Fri');
  assert.equal(live.time, '10:30');
  assert.equal(live.date, '2026-12-25');

  // 2026-12-25T16:50:00Z = Friday 10:20 PM IST -> falls back to 14:15 peak preview
  const fridayNightIst = new Date('2026-12-25T16:50:00Z');
  const afterHours = getInitialCampusSlot(fridayNightIst);
  assert.equal(afterHours.isLiveNow, false);
  assert.equal(afterHours.day, 'Fri');
  assert.equal(afterHours.time, '14:15');
  assert.equal(afterHours.date, '2026-12-25');

  // 2026-12-25T20:00:00Z = Saturday 01:30 AM IST (crosses midnight in IST)
  const saturdayEarlyIst = new Date('2026-12-25T20:00:00Z');
  const rolledDate = getInitialCampusSlot(saturdayEarlyIst);
  assert.equal(rolledDate.isLiveNow, false);
  assert.equal(rolledDate.day, 'Sat');
  assert.equal(rolledDate.date, '2026-12-26');
  assert.equal(rolledDate.time, '14:15');

  // 2026-12-27T06:30:00Z = Sunday 12:00 PM IST -> rolls forward to Monday 14:15 IST
  const sundayIst = new Date('2026-12-27T06:30:00Z');
  const weekend = getInitialCampusSlot(sundayIst);
  assert.equal(weekend.isLiveNow, false);
  assert.equal(weekend.day, 'Mon');
  assert.equal(weekend.time, '14:15');
  assert.equal(weekend.date, '2026-12-28');
});

test('computeRoomStatus appends formatted start/until override time window', () => {
  const ctx = { day: 'Fri' as const, time: '14:15', date: '2026-12-25' };
  const rChem = computeRoomStatus(sampleRooms[2], sampleSlots, sampleBookings, [], ctx);
  assert.equal(rChem.state, 'maintenance');
  assert.match(rChem.reason, /AC compressor inspection/);
  assert.match(rChem.reason, /1:00 PM–4:00 PM/);

  assert.equal(formatOverrideTimeWindow('14:15', '15:30'), '2:15 PM–3:30 PM');
  assert.equal(formatOverrideTimeWindow('', '16:00'), 'until 4:00 PM');
  assert.equal(formatOverrideTimeWindow('09:30', ''), 'from 9:30 AM');
  assert.equal(formatOverrideTimeWindow('', ''), '');
});

test('canUserReceiveNotification delivers student-targeted updates only to students', () => {
  const studentNotif: AppNotification = {
    id: 'n-1',
    kind: 'availability',
    title: 'Room 105 updated',
    message: 'Shifted to Lab 2 (2:15 PM–3:30 PM)',
    createdBy: 'Prof. Mehta',
    createdAt: '2026-12-25T14:15:00Z',
    readBy: [],
    targetRoles: ['student'],
  };

  assert.equal(canUserReceiveNotification({ id: 'u-1', role: 'student' }, studentNotif), true);
  assert.equal(canUserReceiveNotification({ id: 'u-2', role: 'faculty' }, studentNotif), false);
  assert.equal(canUserReceiveNotification({ id: 'u-3', role: 'staff' }, studentNotif), false);
  assert.equal(canUserReceiveNotification({ id: 'u-4', role: 'admin' }, studentNotif), false);
  assert.equal(canUserReceiveNotification({ id: 'u-5', role: 'committee' }, studentNotif), false);
});

test('sanitizeUser sets passwordSet boolean and strips passwordHash', () => {
  const withPass: UserRecord = {
    id: 'u-1',
    name: 'Test User',
    email: 'test@tsec.edu',
    role: 'student',
    department: 'SE Comps',
    permissions: ['view_availability'],
    active: true,
    passwordHash: 'salt:hashedsecret',
    createdAt: '2026-12-25T10:00:00Z',
  };
  const pub = sanitizeUser(withPass);
  assert.equal(pub.passwordSet, true);
  assert.equal('passwordHash' in pub, false);

  const withoutPass: UserRecord = { ...withPass, passwordHash: null, isDemo: true };
  assert.equal(sanitizeUser(withoutPass).passwordSet, false);
});

test('validateEmailPasswordCredentials enforces mandatory email and password fields', () => {
  assert.equal(
    validateEmailPasswordCredentials({ email: '', password: '', mode: 'signin' }).error,
    'Please enter both your email and password.',
  );
  assert.equal(
    validateEmailPasswordCredentials({ email: '', password: 'secret', mode: 'signin' }).error,
    'Please enter your email address.',
  );
  assert.match(
    validateEmailPasswordCredentials({ email: 'not-an-email', password: 'secret', mode: 'signin' }).error ?? '',
    /Incorrect email/i,
  );
  assert.equal(
    validateEmailPasswordCredentials({ email: 'student@tsec.edu', password: '', mode: 'signin' }).error,
    'Please enter your password.',
  );
  assert.equal(
    validateEmailPasswordCredentials({ email: 'student@tsec.edu', password: '123', mode: 'signup' }).error,
    'Password must be at least 6 characters long.',
  );
  assert.equal(
    validateEmailPasswordCredentials({
      email: 'student@tsec.edu',
      password: 'password123',
      confirmPassword: 'password999',
      mode: 'signup',
    }).error,
    'Passwords do not match. Please try again.',
  );
  const ok = validateEmailPasswordCredentials({
    email: ' Student@TSEC.edu ',
    password: 'password123',
    confirmPassword: 'password123',
    mode: 'signup',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.email, 'student@tsec.edu');
});


