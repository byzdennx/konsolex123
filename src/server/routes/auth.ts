import crypto from 'node:crypto';
import { Router } from 'express';
import { serverConfig } from '../config.ts';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import {
  clearAuthCookie,
  requireStaffAuth,
  setAuthCookie,
  signStaffToken,
  signStudentToken,
} from '../middleware/auth.ts';
import {
  checkLoginLockout,
  clearLoginFailures,
  createRateLimiter,
  recordLoginFailure,
} from '../middleware/rateLimit.ts';
import {
  getClientIp,
  hashPassword,
  INPUT_LIMITS,
  sanitizePlainText,
  validateEmail,
  validateFullName,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../security/validation.ts';

const router = Router();

const loginRateLimiter = createRateLimiter({
  name: 'auth-login',
  windowMs: 60 * 1000,
  maxRequests: 20,
});

function hasActiveAdmin(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1")
    .get() as { count: number };
  return row.count > 0;
}

router.get('/bootstrap-status', (_req, res) => {
  const adminExists = hasActiveAdmin();
  const envAdminConfigured = serverConfig.defaultAdminPassword.length >= 8;
  res.json({
    needsSetup: !adminExists && !envAdminConfigured,
    envAdminConfigured,
  });
});

router.post('/bootstrap', loginRateLimiter, (req, res) => {
  if (serverConfig.defaultAdminPassword.length >= 8) {
    res.status(403).json({
      error: 'Admin awal sudah dikonfigurasi melalui environment variable server.',
    });
    return;
  }

  const usernameCheck = validateUsername(req.body?.username);
  if (!usernameCheck.ok) {
    res.status(400).json({ error: usernameCheck.error });
    return;
  }
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.ok) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const fullNameCheck = validateFullName(req.body?.full_name ?? 'Administrator Sekolah');
  if (!fullNameCheck.ok) {
    res.status(400).json({ error: fullNameCheck.error });
    return;
  }
  const passwordCheck = validatePassword(req.body?.password);
  if (!passwordCheck.ok) {
    res.status(400).json({ error: passwordCheck.error });
    return;
  }

  const db = getDb();
  const ip = getClientIp(req);

  try {
    const createdUser = db.transaction(() => {
      const existingCount = db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
        .get() as { count: number };
      if (existingCount.count > 0) {
        return null;
      }

      const passwordHash = hashPassword(passwordCheck.value);
      const info = db
        .prepare(
          `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
           VALUES (?, ?, ?, ?, 'admin', 1)`
        )
        .run(
          usernameCheck.value,
          emailCheck.value,
          fullNameCheck.value,
          passwordHash
        );

      return {
        id: Number(info.lastInsertRowid),
        username: usernameCheck.value,
        email: emailCheck.value,
        fullName: fullNameCheck.value,
        role: 'admin' as const,
      };
    })();

    if (!createdUser) {
      res.status(409).json({ error: 'Setup admin pertama sudah pernah dilakukan dan terkunci.' });
      return;
    }

    const token = signStaffToken(createdUser);
    setAuthCookie(req, res, token);

    logAuditEvent({
      actorType: 'staff',
      actorId: createdUser.id,
      actorUsername: createdUser.username,
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      resourceType: 'user',
      resourceId: createdUser.id,
      ipAddress: ip,
    });

    res.status(201).json({ user: createdUser });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username atau email sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menyelesaikan setup admin.' });
  }
});

router.post('/login', loginRateLimiter, (req, res) => {
  const rawIdentifier = req.body?.username;
  const rawPassword = req.body?.password;

  if (typeof rawIdentifier !== 'string' || typeof rawPassword !== 'string') {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const identifier = rawIdentifier.trim().toLowerCase();
  if (
    identifier.length < INPUT_LIMITS.USERNAME_MIN ||
    identifier.length > INPUT_LIMITS.EMAIL_MAX ||
    rawPassword.length === 0 ||
    rawPassword.length > INPUT_LIMITS.PASSWORD_MAX
  ) {
    res.status(400).json({ error: 'Panjang username atau password melebihi batas aman.' });
    return;
  }

  const lockout = checkLoginLockout(req, identifier);
  if (lockout.blocked) {
    res.status(429).json({
      error: `Terlalu banyak percobaan login gagal. Akun dikunci sementara selama ${Math.ceil(
        (lockout.retryAfterSeconds ?? 60) / 60
      )} menit.`,
      retry_after_seconds: lockout.retryAfterSeconds,
    });
    return;
  }

  const db = getDb();
  const ip = getClientIp(req);

  const user = db
    .prepare(
      `SELECT id, username, email, full_name, password_hash, role, is_active
       FROM users
       WHERE username = ? OR email = ?
       LIMIT 1`
    )
    .get(identifier, identifier) as
    | {
        id: number;
        username: string;
        email: string;
        full_name: string;
        password_hash: string;
        role: 'admin' | 'teacher';
        is_active: number;
      }
    | undefined;

  if (!user || user.is_active !== 1 || !verifyPassword(rawPassword, user.password_hash)) {
    const failure = recordLoginFailure(req, identifier);
    logAuditEvent({
      actorType: 'system',
      actorUsername: identifier,
      action: 'STAFF_LOGIN_FAILED',
      resourceType: 'auth',
      details: { locked: failure.locked },
      ipAddress: ip,
    });
    res.status(401).json({
      error: failure.locked
        ? 'Terlalu banyak percobaan gagal. Akun dikunci selama 15 menit.'
        : 'Username atau password salah.',
    });
    return;
  }

  clearLoginFailures(req, identifier);
  const staffPayload = {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
  };

  const token = signStaffToken(staffPayload);
  setAuthCookie(req, res, token);

  logAuditEvent({
    actorType: 'staff',
    actorId: user.id,
    actorUsername: user.username,
    action: 'STAFF_LOGIN_SUCCESS',
    resourceType: 'auth',
    ipAddress: ip,
  });

  res.json({ user: staffPayload });
});

router.post('/logout', requireStaffAuth, (req, res) => {
  const ip = getClientIp(req);
  if (req.staffUser) {
    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser.id,
      actorUsername: req.staffUser.username,
      action: 'STAFF_LOGOUT',
      resourceType: 'auth',
      ipAddress: ip,
    });
  }
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

router.get('/me', requireStaffAuth, (req, res) => {
  res.json({ user: req.staffUser });
});

router.post('/student-login', loginRateLimiter, (req, res) => {
  const rawIdentifier = req.body?.username ?? req.body?.nisn;
  const rawPassword = req.body?.password;

  if (typeof rawIdentifier !== 'string' || typeof rawPassword !== 'string') {
    res.status(400).json({ error: 'Username/NISN dan password peserta wajib diisi.' });
    return;
  }

  const identifier = sanitizePlainText(rawIdentifier, INPUT_LIMITS.USERNAME_MAX).toLowerCase();
  if (
    identifier.length < 3 ||
    rawPassword.length === 0 ||
    rawPassword.length > INPUT_LIMITS.PASSWORD_MAX
  ) {
    res.status(400).json({ error: 'Format kredensial peserta tidak valid.' });
    return;
  }

  const lockout = checkLoginLockout(req, `student:${identifier}`);
  if (lockout.blocked) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan login peserta gagal. Coba lagi nanti.',
      retry_after_seconds: lockout.retryAfterSeconds,
    });
    return;
  }

  const db = getDb();
  const ip = getClientIp(req);
  const student = db
    .prepare(
      `SELECT id, nisn, username, full_name, class_name, password_hash, is_active
       FROM students
       WHERE username = ? OR nisn = ?
       LIMIT 1`
    )
    .get(identifier, identifier) as
    | {
        id: number;
        nisn: string;
        username: string;
        full_name: string;
        class_name: string;
        password_hash: string;
        is_active: number;
      }
    | undefined;

  if (!student || student.is_active !== 1 || !verifyPassword(rawPassword, student.password_hash)) {
    recordLoginFailure(req, `student:${identifier}`);
    logAuditEvent({
      actorType: 'student',
      actorUsername: identifier,
      action: 'STUDENT_LOGIN_FAILED',
      resourceType: 'auth',
      ipAddress: ip,
    });
    res.status(401).json({ error: 'NISN/username atau password peserta salah.' });
    return;
  }

  clearLoginFailures(req, `student:${identifier}`);
  const token = signStudentToken(student);

  logAuditEvent({
    actorType: 'student',
    actorId: student.id,
    actorUsername: student.username,
    action: 'STUDENT_LOGIN_SUCCESS',
    resourceType: 'auth',
    ipAddress: ip,
  });

  res.json({
    token,
    token_type: 'Bearer',
    student: {
      id: student.id,
      nisn: student.nisn,
      username: student.username,
      full_name: student.full_name,
      class_name: student.class_name,
    },
  });
});

router.post('/verify-access-key', loginRateLimiter, (req, res) => {
  const rawKey = req.body?.access_key;
  if (typeof rawKey !== 'string') {
    res.status(400).json({ error: 'Kode akses wajib diisi.' });
    return;
  }

  const submittedKey = sanitizePlainText(rawKey, 64);
  if (submittedKey.length < 4 || submittedKey.length > 64) {
    res.status(400).json({ error: 'Kode akses harus 4–64 karakter.' });
    return;
  }

  const db = getDb();
  const settings = db
    .prepare('SELECT school_name, domain_url, access_key FROM school_settings WHERE id = 1')
    .get() as
    | { school_name: string; domain_url: string; access_key: string }
    | undefined;

  const activeAccessKey =
    (settings?.access_key && settings.access_key.trim()) || serverConfig.schoolAccessKey;

  if (!activeAccessKey) {
    res.status(403).json({
      error: 'Kode akses sekolah belum dikonfigurasi oleh operator di dashboard.',
    });
    return;
  }

  const expectedBuf = Buffer.from(activeAccessKey, 'utf8');
  const submittedBuf = Buffer.from(submittedKey, 'utf8');
  const isMatch =
    expectedBuf.length === submittedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, submittedBuf);

  const ip = getClientIp(req);
  if (!isMatch) {
    logAuditEvent({
      actorType: 'student',
      actorUsername: 'access-key-gate',
      action: 'ACCESS_KEY_INVALID',
      resourceType: 'school_settings',
      ipAddress: ip,
    });
    res.status(401).json({ error: 'Kode akses sekolah tidak valid.' });
    return;
  }

  res.json({
    valid: true,
    school_name: settings?.school_name || serverConfig.schoolName,
    domain_url: settings?.domain_url || serverConfig.schoolDomainUrl,
  });
});

export default router;
