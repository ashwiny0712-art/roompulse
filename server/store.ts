import fs from 'node:fs';
import path from 'node:path';
import { createInitialDatabase, PersistedDatabase } from './seed';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'roompulse.json');

let store: PersistedDatabase | null = null;

function loadStore(): PersistedDatabase {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      if (
        parsed &&
        parsed.version === 1 &&
        Array.isArray(parsed.rooms) &&
        parsed.rooms.length > 0 &&
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.timetableSlots) &&
        Array.isArray(parsed.bookingRequests) &&
        Array.isArray(parsed.equipmentIssues) &&
        Array.isArray(parsed.notifications) &&
        parsed.rolePermissions
      ) {
        const db = parsed as PersistedDatabase;
        db.rooms = db.rooms.map((room) => ({
          ...room,
          overrideStartTime: room.overrideStartTime ?? '',
          overrideUntil: room.overrideUntil ?? '',
        }));
        db.notifications = db.notifications.map((n) => {
          if (n.targetRoles && n.targetRoles.length > 0) return n;
          if (n.kind === 'availability' || n.kind === 'schedule' || n.kind === 'import') {
            return { ...n, targetRoles: ['student'] };
          }
          if (n.kind === 'booking' || n.kind === 'issue') {
            return { ...n, targetRoles: ['faculty', 'staff', 'admin'] };
          }
          return { ...n, targetRoles: ['admin'] };
        });
        return db;
      }
    }
  } catch {
    // Fall through to deterministic initial seed
  }
  const initial = createInitialDatabase();
  persistStore(initial);
  return initial;
}

export function getStore(): PersistedDatabase {
  if (!store) {
    store = loadStore();
  }
  return store;
}

export function persistStore(db: PersistedDatabase = getStore()): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch {
    // Keep operating cleanly in memory if filesystem is read-only
  }
}
