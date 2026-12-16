import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { readDb, type UserRecord } from './dbStore';

export type AuthRole = 'student' | 'admin';

export interface SessionPayload {
  sub: number | 'admin';
  email: string;
  name: string;
  role: AuthRole;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
  studentUser?: UserRecord;
}

// Per-process cryptographic fallback key when ADMIN_TOKEN_SECRET is unset.
const SESSION_SECRET =
  process.env.ADMIN_TOKEN_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

export function hashPasswordScrypt(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPasswordScrypt(password, salt);
  const actualBuf = Buffer.from(hash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function verifyStudentPassword(user: UserRecord, candidate: string): boolean {
  if (typeof user.passwordHash === 'string' && user.passwordHash.startsWith('scrypt:')) {
    const parts = user.passwordHash.split(':');
    if (parts.length === 3) {
      return verifyPasswordScrypt(candidate, parts[1], parts[2]);
    }
  }
  if (typeof user.password === 'string' && user.password.length > 0) {
    const a = Buffer.from(user.password, 'utf-8');
    const b = Buffer.from(candidate, 'utf-8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'iat' | 'exp'>,
  ttlSeconds = TOKEN_TTL_SECONDS,
): { token: string; expiresIn: number } {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest(),
  );
  return {
    token: `${encodedPayload}.${signature}`,
    expiresIn: ttlSeconds,
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest(),
  );
  const sigBufA = Buffer.from(providedSig, 'utf-8');
  const sigBufB = Buffer.from(expectedSig, 'utf-8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (parsed.role !== 'admin' && parsed.role !== 'student') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Administrator sign-in is required.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Your administrator session is invalid or has expired.' });
    return;
  }
  if (payload.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Student accounts cannot access administrator privileges.' });
    return;
  }
  req.auth = payload;
  next();
}

export async function attachOptionalStudent(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'student' || typeof payload.sub !== 'number') {
    next();
    return;
  }
  try {
    const db = await readDb();
    const user = db.users.find((u) => u.id === payload.sub);
    if (user && user.isActive !== false) {
      req.auth = payload;
      req.studentUser = user;
    }
  } catch {
    // Ignore DB errors in optional middleware
  }
  next();
}

export async function requireActiveStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in first.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'student' || typeof payload.sub !== 'number') {
    res.status(401).json({ error: 'Your student session is invalid or has expired.' });
    return;
  }
  const db = await readDb();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Student account not found.' });
    return;
  }
  if (user.isActive === false) {
    res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
    return;
  }
  req.auth = payload;
  req.studentUser = user;
  next();
}
