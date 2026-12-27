import { getNextDateForDay, getTodayIsoDate } from '../shared/logic';
import {
  AppNotification,
  BookingRequest,
  DEFAULT_ROLE_PERMISSIONS,
  DAYS_OF_WEEK,
  EquipmentIssue,
  Permission,
  RoomRecord,
  TimetableSlot,
  UserRecord,
  UserRole,
} from '../shared/types';

export interface PersistedDatabase {
  version: number;
  rolePermissions: Record<UserRole, Permission[]>;
  users: UserRecord[];
  rooms: RoomRecord[];
  timetableSlots: TimetableSlot[];
  bookingRequests: BookingRequest[];
  equipmentIssues: EquipmentIssue[];
  notifications: AppNotification[];
  adminClaimed: boolean;
}

function buildRooms(): RoomRecord[] {
  const rooms: RoomRecord[] = [];

  // 1st Floor: Classrooms 101 to 121 (exact handwritten plan)
  for (let num = 101; num <= 121; num += 1) {
    const amenities: string[] = ['Wi-Fi', 'Whiteboard'];
    if (num % 2 === 1 || num <= 108) amenities.push('Projector');
    if (num <= 116 || num === 120) amenities.push('AC');
    if (num % 5 === 0) amenities.push('Smart Board');
    const capacity = num <= 106 ? 70 : num <= 115 ? 60 : 50;

    rooms.push({
      id: `room-${num}`,
      roomNumber: String(num),
      name: `Classroom ${num}`,
      floor: 1,
      category: 'classroom',
      capacity,
      amenities,
      manualOverride: num === 107 ? 'free' : num === 114 ? 'maintenance' : 'none',
      overrideNote:
        num === 107
          ? 'Lecture wrapped up 25 min early'
          : num === 114
            ? 'Ceiling projector bracket service'
            : '',
      overrideStartTime: num === 107 ? '13:40' : num === 114 ? '13:00' : '',
      overrideUntil: num === 107 ? '14:30' : num === 114 ? '15:30' : '',
      overrideBy: num === 107 ? 'Prof. Meera Kulkarni' : num === 114 ? 'Rajesh Nair' : '',
      overrideUpdatedAt: num === 107 || num === 114 ? '2026-12-25T13:40:00.000Z' : null,
    });
  }

  // 2nd Floor: CC1 & CC2 Lab, Lab 1, Lab 2, Lab 3, Lab 4
  const floor2: Array<{
    id: string;
    roomNumber: string;
    name: string;
    capacity: number;
    amenities: string[];
  }> = [
    { id: 'room-cc1', roomNumber: '201', name: 'CC1 Lab', capacity: 48, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Projector', 'UPS'] },
    { id: 'room-cc2', roomNumber: '202', name: 'CC2 Lab', capacity: 48, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Projector', 'UPS'] },
    { id: 'room-lab1', roomNumber: '203', name: 'Lab 1', capacity: 36, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Whiteboard'] },
    { id: 'room-lab2', roomNumber: '204', name: 'Lab 2', capacity: 36, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Projector'] },
    { id: 'room-lab3', roomNumber: '205', name: 'Lab 3', capacity: 32, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Whiteboard'] },
    { id: 'room-lab4', roomNumber: '206', name: 'Lab 4', capacity: 32, amenities: ['Workstations', 'AC', 'Wi-Fi', 'Projector'] },
  ];
  for (const r of floor2) {
    rooms.push({
      ...r,
      floor: 2,
      category: 'computer_lab',
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    });
  }

  // 3rd Floor: Chemistry Lab, Gen AI Lab, Language Lab
  rooms.push(
    {
      id: 'room-chem',
      roomNumber: '301',
      name: 'Chemistry Lab',
      floor: 3,
      category: 'science_lab',
      capacity: 32,
      amenities: ['Lab Benches', 'Fume Hood', 'Wi-Fi', 'Whiteboard'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-genai-3',
      roomNumber: '302',
      name: 'Gen AI Lab',
      floor: 3,
      category: 'ai_lab',
      capacity: 40,
      amenities: ['GPU Workstations', 'AC', 'Wi-Fi', 'Smart Board', 'Projector'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-lang',
      roomNumber: '303',
      name: 'Language Lab',
      floor: 3,
      category: 'language_lab',
      capacity: 36,
      amenities: ['Audio Booths', 'AC', 'Wi-Fi', 'Projector'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
  );

  // 4th Floor: Physics Lab 1 & 2, Electrical Lab, Electronics Lab 1, 2 & 3, Gen AI Lab
  rooms.push(
    {
      id: 'room-phy1',
      roomNumber: '401',
      name: 'Physics Lab 1',
      floor: 4,
      category: 'science_lab',
      capacity: 30,
      amenities: ['Optics Benches', 'Wi-Fi', 'Whiteboard'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-phy2',
      roomNumber: '402',
      name: 'Physics Lab 2',
      floor: 4,
      category: 'science_lab',
      capacity: 30,
      amenities: ['Lab Benches', 'Wi-Fi', 'Whiteboard'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-elec',
      roomNumber: '403',
      name: 'Electrical Lab',
      floor: 4,
      category: 'electrical_lab',
      capacity: 32,
      amenities: ['Power Benches', 'Oscilloscopes', 'Safety Shutoff', 'Whiteboard'],
      manualOverride: 'maintenance',
      overrideNote: 'Routine circuit breaker calibration',
      overrideStartTime: '12:15',
      overrideUntil: '16:00',
      overrideBy: 'Rajesh Nair',
      overrideUpdatedAt: '2026-12-25T12:15:00.000Z',
    },
    {
      id: 'room-ec1',
      roomNumber: '404',
      name: 'Electronics Lab 1',
      floor: 4,
      category: 'electronics_lab',
      capacity: 32,
      amenities: ['Oscilloscopes', 'Soldering Stations', 'AC', 'Wi-Fi'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-ec2',
      roomNumber: '405',
      name: 'Electronics Lab 2',
      floor: 4,
      category: 'electronics_lab',
      capacity: 32,
      amenities: ['Oscilloscopes', 'FPGA Kits', 'AC', 'Wi-Fi'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-ec3',
      roomNumber: '406',
      name: 'Electronics Lab 3',
      floor: 4,
      category: 'electronics_lab',
      capacity: 30,
      amenities: ['IoT Kits', 'Oscilloscopes', 'AC', 'Wi-Fi', 'Projector'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
    {
      id: 'room-genai-4',
      roomNumber: '407',
      name: 'Gen AI Lab',
      floor: 4,
      category: 'ai_lab',
      capacity: 40,
      amenities: ['GPU Workstations', 'AC', 'Wi-Fi', 'Projector', 'UPS'],
      manualOverride: 'none',
      overrideNote: '',
      overrideStartTime: '',
      overrideUntil: '',
      overrideBy: '',
      overrideUpdatedAt: null,
    },
  );

  return rooms;
}

function buildUsers(): UserRecord[] {
  const created = '2026-12-01T08:00:00.000Z';
  return [
    {
      id: 'u-admin-1',
      name: 'Ashwin Yadav',
      email: 'ashwiny07.12@gmail.com',
      role: 'admin',
      department: 'Campus Operations',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
    {
      id: 'u-fac-1',
      name: 'Prof. Meera Kulkarni',
      email: 'meera.kulkarni@tsec.edu',
      role: 'faculty',
      department: 'Computer Engineering',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.faculty],
      active: true,
      passwordHash: null,
      isDemo: true,
      createdAt: created,
    },
    {
      id: 'u-fac-2',
      name: 'Prof. Vikram Deshmukh',
      email: 'vikram.deshmukh@tsec.edu',
      role: 'faculty',
      department: 'Information Technology',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.faculty],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
    {
      id: 'u-fac-3',
      name: 'Dr. Ananya Iyer',
      email: 'ananya.iyer@tsec.edu',
      role: 'faculty',
      department: 'AI & Data Science',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.faculty],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
    {
      id: 'u-fac-4',
      name: 'Prof. Sanjay Joshi',
      email: 'sanjay.joshi@tsec.edu',
      role: 'faculty',
      department: 'Applied Sciences',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.faculty],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
    {
      id: 'u-staff-1',
      name: 'Rajesh Nair',
      email: 'rajesh.nair@tsec.edu',
      role: 'staff',
      department: 'Labs & Facilities',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.staff],
      active: true,
      passwordHash: null,
      isDemo: true,
      createdAt: created,
    },
    {
      id: 'u-staff-2',
      name: 'Kavita Sawant',
      email: 'kavita.sawant@tsec.edu',
      role: 'staff',
      department: 'Electronics Maintenance',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.staff],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
    {
      id: 'u-com-1',
      name: 'Riya Shah',
      email: 'riya.shah@tsec.edu',
      role: 'committee',
      department: 'TSEC CodeCell',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.committee],
      active: true,
      passwordHash: null,
      isDemo: true,
      createdAt: created,
    },
    {
      id: 'u-stu-1',
      name: 'Aarav Mehta',
      email: 'aarav.mehta@tsec.edu',
      role: 'student',
      department: 'SE Computer Engg',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.student],
      active: true,
      passwordHash: null,
      isDemo: true,
      createdAt: created,
    },
    {
      id: 'u-stu-2',
      name: 'Diya Patel',
      email: 'diya.patel@tsec.edu',
      role: 'student',
      department: 'TE Information Tech',
      permissions: [...DEFAULT_ROLE_PERMISSIONS.student],
      active: true,
      passwordHash: null,
      createdAt: created,
    },
  ];
}

function buildTimetableSlots(): TimetableSlot[] {
  const slots: TimetableSlot[] = [];
  let seq = 1;
  const add = (
    roomId: string,
    dayOfWeek: (typeof DAYS_OF_WEEK)[number],
    startTime: string,
    endTime: string,
    subject: string,
    division: string,
    facultyId: string,
    facultyName: string,
    status: TimetableSlot['status'] = 'scheduled',
  ) => {
    slots.push({
      id: `slot-${seq++}`,
      roomId,
      dayOfWeek,
      startTime,
      endTime,
      subject,
      division,
      facultyId,
      facultyName,
      status,
    });
  };

  // Prof. Meera Kulkarni's recurring weekly teaching schedule (for crisp mobile faculty testing)
  const mkDays: Array<(typeof DAYS_OF_WEEK)[number]> = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  for (const day of mkDays) {
    add('room-101', day, '09:00', '10:00', 'Data Structures', 'SE Comps A', 'u-fac-1', 'Prof. Meera Kulkarni');
    add('room-104', day, '11:00', '12:00', 'Analysis of Algorithms', 'SE Comps B', 'u-fac-1', 'Prof. Meera Kulkarni');
    if (day === 'Mon' || day === 'Wed' || day === 'Fri') {
      add('room-102', day, '14:00', '15:00', 'Operating Systems', 'TE Comps A', 'u-fac-1', 'Prof. Meera Kulkarni');
    } else {
      add('room-cc1', day, '13:30', '15:30', 'OS Lab Practical', 'TE Comps A1', 'u-fac-1', 'Prof. Meera Kulkarni');
    }
    if (day === 'Tue' || day === 'Thu' || day === 'Fri') {
      add('room-lab1', day, '15:30', '17:00', 'DS Mini-Project Lab', 'SE Comps A2', 'u-fac-1', 'Prof. Meera Kulkarni');
    }
  }
  add('room-103', 'Sat', '10:00', '11:30', 'Competitive Coding Tutorial', 'SE Comps', 'u-fac-1', 'Prof. Meera Kulkarni');

  // Rich cross-campus schedule across all 4 floors and teaching windows (09:00-17:30)
  for (const day of DAYS_OF_WEEK) {
    const isSat = day === 'Sat';
    // 1st floor classrooms
    add('room-103', day, '09:00', '10:00', 'Engineering Mathematics III', 'SE IT A', 'u-fac-4', 'Prof. Sanjay Joshi');
    add('room-105', day, '10:00', '11:00', 'Database Management Systems', 'SE Comps C', 'u-fac-2', 'Prof. Vikram Deshmukh');
    add('room-106', day, '10:00', '11:30', 'Computer Networks', 'TE IT A', 'u-fac-2', 'Prof. Vikram Deshmukh');
    add('room-108', day, '11:00', '12:00', 'Machine Learning Foundations', 'TE AIDS A', 'u-fac-3', 'Dr. Ananya Iyer');
    add('room-110', day, '12:00', '13:00', 'Engineering Chemistry', 'FE Div B', 'u-fac-4', 'Prof. Sanjay Joshi');
    add('room-112', day, '13:00', '14:00', 'Discrete Structures', 'SE IT B', 'u-fac-2', 'Prof. Vikram Deshmukh');
    if (!isSat) {
      add('room-105', day, '13:30', '14:30', 'Software Engineering', 'TE Comps B', 'u-fac-2', 'Prof. Vikram Deshmukh');
      add('room-107', day, '13:30', '14:30', 'Computer Graphics', 'SE Comps B', 'u-fac-3', 'Dr. Ananya Iyer');
      add('room-109', day, '14:00', '15:00', 'Deep Learning', 'BE AIDS A', 'u-fac-3', 'Dr. Ananya Iyer');
      add('room-111', day, '14:00', '15:30', 'Web Computing', 'TE IT B', 'u-fac-2', 'Prof. Vikram Deshmukh');
      add('room-115', day, '13:30', '15:00', 'Engineering Physics I', 'FE Div A', 'u-fac-4', 'Prof. Sanjay Joshi');
      add('room-118', day, '14:00', '15:00', 'Professional Communication', 'FE Div C', 'u-fac-4', 'Prof. Sanjay Joshi');
      add('room-120', day, '14:30', '15:30', 'Cloud Infrastructure', 'BE Comps A', 'u-fac-2', 'Prof. Vikram Deshmukh');
      add('room-116', day, '16:00', '17:00', 'Cyber Security Basics', 'TE Comps C', 'u-fac-2', 'Prof. Vikram Deshmukh');
      add('room-119', day, '15:30', '16:30', 'Applied Linear Algebra', 'SE AIDS B', 'u-fac-3', 'Dr. Ananya Iyer');
      add('room-101', day, '16:00', '17:00', 'System Design Seminar', 'BE Comps B', 'u-fac-1', 'Prof. Meera Kulkarni');
    }

    // 2nd floor labs (CC1, CC2, Lab 1-4)
    add('room-cc2', day, '09:30', '11:30', 'DBMS Practical', 'SE Comps C1', 'u-fac-2', 'Prof. Vikram Deshmukh');
    add('room-lab2', day, '10:00', '12:00', 'Python Programming Lab', 'FE Div A1', 'u-fac-3', 'Dr. Ananya Iyer');
    if (!isSat) {
      add('room-cc1', day, '10:00', '12:00', 'Full-Stack Web Lab', 'TE IT A1', 'u-fac-2', 'Prof. Vikram Deshmukh');
      if (day === 'Mon' || day === 'Wed' || day === 'Fri') {
        add('room-cc2', day, '13:30', '15:30', 'Cloud Computing Lab', 'BE Comps A1', 'u-fac-2', 'Prof. Vikram Deshmukh');
        add('room-lab3', day, '14:00', '16:00', 'Network Security Lab', 'TE IT B2', 'u-fac-2', 'Prof. Vikram Deshmukh');
      } else {
        add('room-lab4', day, '13:30', '15:30', 'Java Lab', 'SE IT A2', 'u-fac-2', 'Prof. Vikram Deshmukh');
      }
    }

    // 3rd floor labs (Chemistry Lab, Gen AI Lab, Language Lab)
    add('room-chem', day, '09:00', '11:00', 'Applied Chemistry Practical', 'FE Div B1', 'u-fac-4', 'Prof. Sanjay Joshi');
    add('room-genai-3', day, '10:30', '12:30', 'LLM Fine-Tuning Studio', 'BE AIDS A1', 'u-fac-3', 'Dr. Ananya Iyer');
    if (!isSat) {
      add('room-genai-3', day, '13:30', '15:30', 'Prompt Engineering & RAG Lab', 'TE AIDS B1', 'u-fac-3', 'Dr. Ananya Iyer');
      add('room-lang', day, '11:00', '12:30', 'Technical Communication Lab', 'FE Div D1', 'u-fac-4', 'Prof. Sanjay Joshi');
    }

    // 4th floor labs (Physics 1-2, Electrical, Electronics 1-3, Gen AI Lab)
    add('room-phy1', day, '10:00', '12:00', 'Engineering Physics Practical', 'FE Div C1', 'u-fac-4', 'Prof. Sanjay Joshi');
    if (!isSat) {
      add('room-phy2', day, '13:30', '15:30', 'Optics & Laser Lab', 'FE Div D2', 'u-fac-4', 'Prof. Sanjay Joshi');
      add('room-ec1', day, '14:00', '16:00', 'Digital Logic Design Lab', 'SE Comps B1', 'u-fac-4', 'Prof. Sanjay Joshi');
      add('room-ec3', day, '11:00', '13:00', 'Embedded Systems Lab', 'TE EXTC A1', 'u-fac-4', 'Prof. Sanjay Joshi');
      add('room-genai-4', day, '14:00', '16:00', 'Computer Vision Studio', 'BE AIDS B1', 'u-fac-3', 'Dr. Ananya Iyer');
    }
  }

  return slots;
}

function buildBookings(): BookingRequest[] {
  const today = getTodayIsoDate();
  const nextMon = getNextDateForDay('Mon');
  return [
    {
      id: 'bk-1',
      roomId: 'room-cc1',
      date: today,
      startTime: '14:00',
      endTime: '15:30',
      purpose: 'React & TypeScript Sprint',
      organizer: 'TSEC CodeCell',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'approved',
      approvedBy: 'Prof. Meera Kulkarni',
      decisionNote: 'Ensure lab machines are logged out after session.',
      createdAt: '2026-12-24T11:20:00.000Z',
    },
    {
      id: 'bk-2',
      roomId: 'room-103',
      date: today,
      startTime: '14:00',
      endTime: '15:30',
      purpose: 'Hackathon Pitch Rehearsal',
      organizer: 'IETE TSEC',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'pending',
      approvedBy: null,
      decisionNote: '',
      createdAt: '2026-12-25T09:10:00.000Z',
    },
    {
      id: 'bk-3',
      roomId: 'room-lang',
      date: today,
      startTime: '15:00',
      endTime: '16:30',
      purpose: 'MUN Debate Orientation',
      organizer: 'Literary & Debate Club',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'pending',
      approvedBy: null,
      decisionNote: '',
      createdAt: '2026-12-25T10:05:00.000Z',
    },
    {
      id: 'bk-4',
      roomId: 'room-113',
      date: today,
      startTime: '14:00',
      endTime: '15:00',
      purpose: 'Placement Resume Clinic',
      organizer: 'Training & Placement Cell',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'pending',
      approvedBy: null,
      decisionNote: '',
      createdAt: '2026-12-25T11:45:00.000Z',
    },
    {
      id: 'bk-5',
      roomId: 'room-106',
      date: nextMon,
      startTime: '16:00',
      endTime: '17:30',
      purpose: 'Open Source Kickoff',
      organizer: 'TSEC CodeCell',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'approved',
      approvedBy: 'Prof. Vikram Deshmukh',
      decisionNote: 'Confirmed.',
      createdAt: '2026-12-23T15:30:00.000Z',
    },
    {
      id: 'bk-6',
      roomId: 'room-101',
      date: today,
      startTime: '09:00',
      endTime: '10:00',
      purpose: 'Orientation Briefing',
      organizer: 'NSS Unit',
      requestedById: 'u-com-1',
      requestedByName: 'Riya Shah',
      status: 'rejected',
      approvedBy: 'Prof. Meera Kulkarni',
      decisionNote: 'Overlaps SE Comps A Data Structures lecture; please pick 103 or 106.',
      createdAt: '2026-12-23T12:00:00.000Z',
    },
  ];
}

function buildIssues(): EquipmentIssue[] {
  return [
    {
      id: 'iss-1',
      roomId: 'room-lab3',
      category: 'AC',
      description: 'Left split unit blowing warm air; room gets humid during 2-hour labs.',
      status: 'open',
      reportCount: 3,
      reporters: ['Riya Shah', 'Prof. Vikram Deshmukh', 'Kavita Sawant'],
      reportedById: 'u-com-1',
      reportedByName: 'Riya Shah',
      createdAt: '2026-12-25T08:45:00.000Z',
      updatedAt: '2026-12-25T12:20:00.000Z',
      resolvedAt: null,
    },
    {
      id: 'iss-2',
      roomId: 'room-114',
      category: 'Projector',
      description: 'HDMI cable loose at ceiling mount; intermittent flicker.',
      status: 'in_progress',
      reportCount: 2,
      reporters: ['Prof. Meera Kulkarni', 'Rajesh Nair'],
      reportedById: 'u-fac-1',
      reportedByName: 'Prof. Meera Kulkarni',
      createdAt: '2026-12-25T09:30:00.000Z',
      updatedAt: '2026-12-25T13:15:00.000Z',
      resolvedAt: null,
    },
    {
      id: 'iss-3',
      roomId: 'room-ec2',
      category: 'Wi-Fi',
      description: 'Access point drops connections on the back workbench row.',
      status: 'open',
      reportCount: 2,
      reporters: ['Prof. Sanjay Joshi', 'Riya Shah'],
      reportedById: 'u-fac-4',
      reportedByName: 'Prof. Sanjay Joshi',
      createdAt: '2026-12-24T15:10:00.000Z',
      updatedAt: '2026-12-25T10:30:00.000Z',
      resolvedAt: null,
    },
    {
      id: 'iss-4',
      roomId: 'room-elec',
      category: 'Power',
      description: 'Bench 4 MCB tripping under inductive load; under calibration.',
      status: 'in_progress',
      reportCount: 1,
      reporters: ['Rajesh Nair'],
      reportedById: 'u-staff-1',
      reportedByName: 'Rajesh Nair',
      createdAt: '2026-12-25T11:50:00.000Z',
      updatedAt: '2026-12-25T12:15:00.000Z',
      resolvedAt: null,
    },
    {
      id: 'iss-5',
      roomId: 'room-108',
      category: 'Projector',
      description: 'Lamp replaced and keystone recalibrated.',
      status: 'resolved',
      reportCount: 1,
      reporters: ['Dr. Ananya Iyer'],
      reportedById: 'u-fac-3',
      reportedByName: 'Dr. Ananya Iyer',
      createdAt: '2026-12-22T10:00:00.000Z',
      updatedAt: '2026-12-23T14:00:00.000Z',
      resolvedAt: '2026-12-23T14:00:00.000Z',
    },
  ];
}

function buildNotifications(): AppNotification[] {
  return [
    {
      id: 'notif-1',
      kind: 'availability',
      title: 'Room 107 marked Free early',
      message: 'Prof. Meera Kulkarni cleared Classroom 107 (1:40 PM–2:30 PM) — lecture wrapped up 25 min early.',
      roomId: 'room-107',
      createdBy: 'Prof. Meera Kulkarni',
      createdAt: '2026-12-25T13:40:00.000Z',
      readBy: [],
      targetRoles: ['student'],
    },
    {
      id: 'notif-2',
      kind: 'booking',
      title: 'Pending booking for Room 113',
      message: 'Training & Placement Cell requested Classroom 113 today (14:00–15:00) for Placement Resume Clinic.',
      roomId: 'room-113',
      createdBy: 'Riya Shah',
      createdAt: '2026-12-25T11:45:00.000Z',
      readBy: [],
      targetRoles: ['faculty', 'staff', 'admin'],
    },
    {
      id: 'notif-3',
      kind: 'issue',
      title: '3 merged AC reports in Lab 3',
      message: 'Auto-triage grouped 3 duplicate AC cooling alerts for Lab 3 (2nd Floor).',
      roomId: 'room-lab3',
      createdBy: 'Auto-Triage',
      createdAt: '2026-12-25T12:20:00.000Z',
      readBy: ['u-staff-1'],
      targetRoles: ['faculty', 'staff', 'admin'],
    },
    {
      id: 'notif-4',
      kind: 'availability',
      title: 'Electrical Lab under maintenance',
      message: 'Rajesh Nair scheduled routine circuit breaker calibration on the 4th Floor (12:15 PM–4:00 PM).',
      roomId: 'room-elec',
      createdBy: 'Rajesh Nair',
      createdAt: '2026-12-25T12:15:00.000Z',
      readBy: [],
      targetRoles: ['student'],
    },
  ];
}

export function createInitialDatabase(): PersistedDatabase {
  return {
    version: 1,
    rolePermissions: {
      student: [...DEFAULT_ROLE_PERMISSIONS.student],
      committee: [...DEFAULT_ROLE_PERMISSIONS.committee],
      faculty: [...DEFAULT_ROLE_PERMISSIONS.faculty],
      staff: [...DEFAULT_ROLE_PERMISSIONS.staff],
      admin: [...DEFAULT_ROLE_PERMISSIONS.admin],
    },
    users: buildUsers(),
    rooms: buildRooms(),
    timetableSlots: buildTimetableSlots(),
    bookingRequests: buildBookings(),
    equipmentIssues: buildIssues(),
    notifications: buildNotifications(),
    adminClaimed: false,
  };
}
