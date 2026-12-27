import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { hasPermission } from '../shared/logic';
import { Permission, UserRecord } from '../shared/types';
import { getStore } from './store';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

interface SessionEntry {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const sessions = new Map<string, SessionEntry>();

export interface AuthenticatedRequest extends Request {
  authUser?: UserRecord;
  authToken?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(token, {
    token,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}

export function revokeSessionsForUser(userId: string): void {
  for (const [token, entry] of sessions.entries()) {
    if (entry.userId === userId) {
      sessions.delete(token);
    }
  }
}

export function resolveSessionUser(token: string | undefined | null): UserRecord | null {
  if (!token || typeof token !== 'string') return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  const user = getStore().users.find((u) => u.id === entry.userId);
  if (!user || !user.active) {
    sessions.delete(token);
    return null;
  }
  return user;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(header.trim());
  return match ? match[1] : null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = resolveSessionUser(token);
  if (!token || !user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authToken = token;
  req.authUser = user;
  next();
}

export function requirePermission(...perms: Permission[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const allowed = perms.some((p) => hasPermission(user, p));
    if (!allowed) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

export function isDemoLoginEnabled(): boolean {
  return (process.env.DISABLE_DEMO_LOGIN ?? '').trim().toLowerCase() !== 'true';
}
