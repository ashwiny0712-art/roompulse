import { ComputedRoomState, RoomRecord } from '../../shared/types';

export function getFloorLabel(floor: number): string {
  if (floor === 1) return '1st Floor';
  if (floor === 2) return '2nd Floor';
  if (floor === 3) return '3rd Floor';
  return '4th Floor';
}

export function getFloorSubtitle(floor: number): string {
  if (floor === 1) return 'Classrooms 101–121';
  if (floor === 2) return 'CC1, CC2 & Labs 1–4';
  if (floor === 3) return 'Chemistry, Gen AI & Language';
  return 'Physics, Electrical, Electronics & Gen AI';
}

export function getRoomDisplayTitle(room: RoomRecord): string {
  return room.category === 'classroom' ? room.roomNumber : room.name;
}

export function getRoomFullTitle(room: RoomRecord): string {
  return room.category === 'classroom'
    ? `Classroom ${room.roomNumber}`
    : `${room.name} (${room.roomNumber})`;
}

export function getStatusStyles(state: ComputedRoomState): {
  surface: string;
  border: string;
  text: string;
  hoverBorder: string;
  solid: string;
} {
  if (state === 'free') {
    return {
      surface: 'bg-[#F0FDF4]',
      border: 'border-[#BBF7D0]',
      text: 'text-[#15803D]',
      hoverBorder: 'hover:border-[#4ADE80]',
      solid: 'bg-[#15803D] text-white',
    };
  }
  if (state === 'occupied') {
    return {
      surface: 'bg-[#FEF2F2]',
      border: 'border-[#FECACA]',
      text: 'text-[#B91C1C]',
      hoverBorder: 'hover:border-[#F87171]',
      solid: 'bg-[#B91C1C] text-white',
    };
  }
  return {
    surface: 'bg-[#FFFBEB]',
    border: 'border-[#FDE68A]',
    text: 'text-[#B45309]',
    hoverBorder: 'hover:border-[#FBBF24]',
    solid: 'bg-[#B45309] text-white',
  };
}

export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  return `${diffDay}d ago`;
}

export function formatDateShort(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function getInitials(name: string): string {
  const parts = name
    .replace(/^(Prof\.|Dr\.|Mr\.|Ms\.)\s+/i, '')
    .trim()
    .split(/\s+/);
  if (parts.length === 0) return 'RP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
