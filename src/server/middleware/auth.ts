import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { serverConfig } from '../config.ts';
import { getDb } from '../db/index.ts';

export const STAFF_COOKIE_NAME = 'myexam_token';

export interface StaffTokenPayload {
  sub: string;
  userId: number;
  username: string;
  role: 'admin' | 'teacher';
  tokenType: 'staff';
}

export interface StudentTokenPayload {
  sub: string;
  studentId: number;
  nisn: string;
  username: string;
  fullName: string;
  className: string;
  tokenType: 'student';
}

declare global {
  namespace Express {
    interface Request {
      staffUser?: {
        id: number;
        username: string;
        email: string;
        fullName: string;
        role: 'admin' | 'teacher';
      };
      studentUser?: {
        id: number;
        nisn: string;
        username: string;
        fullName: string;
        className: string;
      };
      authTransport?: 'cookie' | 'bearer';
    }
  }
}

export function signStaffToken(user: {
  id: number;
  username: string;
  role: 'admin' | 'teacher';
}): string {
  const payload: StaffTokenPayload = {
    sub: String(user.id),
    userId: user.id,
    username: user.username,
    role: user.role,
    tokenType: 'staff',
  };
  return jwt.sign(payload, serverConfig.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: serverConfig.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function signStudentToken(student: {
  id: number;
  nisn: string;
  username: string;
  full_name: string;
  class_name: string;
}): string {
  const payload: StudentTokenPayload = {
    sub: String(student.id),
    studentId: student.id,
    nisn: student.nisn,
    username: student.username,
    fullName: student.full_name,
    className: student.class_name,
    tokenType: 'student',
  };
  return jwt.sign(payload, serverConfig.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: serverConfig.studentJwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps =
    serverConfig.cookieSecureMode === 'true' ||
    (serverConfig.cookieSecureMode !== 'false' &&
      (req.secure || forwardedProto === 'https'));

  const parts = [
    `${STAFF_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${8 * 60 * 60}`,
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(req: Request, res: Response): void {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps =
    serverConfig.cookieSecureMode === 'true' ||
    (serverConfig.cookieSecureMode !== 'false' &&
      (req.secure || forwardedProto === 'https'));

  const parts = [
    `${STAFF_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyCsrfForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'XMLHttpRequest' || customHeader === 'MyExamClient') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        return true;
      }
      if (serverConfig.corsAllowedOrigins.includes(origin)) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function requireStaffAuth(req: Request, res: Response, next: NextFunction): void {
  let token: string | undefined;
  let transport: 'cookie' | 'bearer' = 'bearer';

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
    transport = 'bearer';
  } else if (req.cookies && typeof req.cookies[STAFF_COOKIE_NAME] === 'string') {
    token = req.cookies[STAFF_COOKIE_NAME];
    transport = 'cookie';
  }

  if (!token) {
    res.status(401).json({ error: 'Sesi autentikasi tidak ditemukan. Silakan login terlebih dahulu.' });
    return;
  }

  if (transport === 'cookie' && !verifyCsrfForCookieMutation(req)) {
    res.status(403).json({ error: 'Validasi CSRF gagal: Origin atau header tidak valid.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, serverConfig.jwtSecret, {
      algorithms: ['HS256'],
    }) as StaffTokenPayload;

    if (decoded.tokenType !== 'staff' || typeof decoded.userId !== 'number') {
      res.status(401).json({ error: 'Token tidak valid untuk akses staf.' });
      return;
    }

    const db = getDb();
    const user = db
      .prepare('SELECT id, username, email, full_name, role, is_active FROM users WHERE id = ?')
      .get(decoded.userId) as
      | {
          id: number;
          username: string;
          email: string;
          full_name: string;
          role: 'admin' | 'teacher';
          is_active: number;
        }
      | undefined;

    if (!user || user.is_active !== 1) {
      res.status(401).json({ error: 'Akun tidak aktif atau sudah dihapus.' });
      return;
    }

    req.staffUser = {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    };
    req.authTransport = transport;
    next();
  } catch {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
  }
}

export function requireRole(...roles: Array<'admin' | 'teacher'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.staffUser) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!roles.includes(req.staffUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki izin peran untuk tindakan ini.' });
      return;
    }
    next();
  };
}

export function requireStudentAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Bearer token peserta wajib disertakan.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, serverConfig.jwtSecret, {
      algorithms: ['HS256'],
    }) as StudentTokenPayload;

    if (decoded.tokenType !== 'student' || typeof decoded.studentId !== 'number') {
      res.status(401).json({ error: 'Token tidak valid untuk peserta ujian.' });
      return;
    }

    const db = getDb();
    const student = db
      .prepare('SELECT id, nisn, username, full_name, class_name, is_active FROM students WHERE id = ?')
      .get(decoded.studentId) as
      | {
          id: number;
          nisn: string;
          username: string;
          full_name: string;
          class_name: string;
          is_active: number;
        }
      | undefined;

    if (!student || student.is_active !== 1) {
      res.status(401).json({ error: 'Akun peserta tidak aktif.' });
      return;
    }

    req.studentUser = {
      id: student.id,
      nisn: student.nisn,
      username: student.username,
      fullName: student.full_name,
      className: student.class_name,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Token peserta tidak valid atau sudah kedaluwarsa.' });
  }
}
