import { Router } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import { requireRole, requireStaffAuth } from '../middleware/auth.ts';
import {
  getClientIp,
  hashPassword,
  validateEmail,
  validateFullName,
  validatePassword,
  validateUsername,
} from '../security/validation.ts';

const router = Router();

router.use(requireStaffAuth);
router.use(requireRole('admin'));

router.get('/', (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT id, username, email, full_name, role, is_active, created_at, updated_at
       FROM users
       ORDER BY role ASC, created_at DESC`
    )
    .all();
  res.json({ users });
});

router.post('/', (req, res) => {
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

  const fullNameCheck = validateFullName(req.body?.full_name);
  if (!fullNameCheck.ok) {
    res.status(400).json({ error: fullNameCheck.error });
    return;
  }

  const passwordCheck = validatePassword(req.body?.password);
  if (!passwordCheck.ok) {
    res.status(400).json({ error: passwordCheck.error });
    return;
  }

  const role = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'teacher' ? 'teacher' : null;
  if (!role) {
    res.status(400).json({ error: "Peran tidak valid. Gunakan 'admin' atau 'teacher'." });
    return;
  }

  const db = getDb();
  const ip = getClientIp(req);

  try {
    const passwordHash = hashPassword(passwordCheck.value);
    const info = db
      .prepare(
        `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(usernameCheck.value, emailCheck.value, fullNameCheck.value, passwordHash, role);

    const created = db
      .prepare(
        `SELECT id, username, email, full_name, role, is_active, created_at, updated_at
         FROM users WHERE id = ?`
      )
      .get(info.lastInsertRowid);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: Number(info.lastInsertRowid),
      details: { username: usernameCheck.value, role },
      ipAddress: ip,
    });

    res.status(201).json({ user: created });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username atau email sudah terdaftar.' });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat akun pengguna.' });
  }
});

router.patch('/:id', (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'ID pengguna tidak valid.' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id, username, email, full_name, role, is_active FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: number;
        username: string;
        email: string;
        full_name: string;
        role: 'admin' | 'teacher';
        is_active: number;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }

  let nextEmail = existing.email;
  if (req.body?.email !== undefined) {
    const emailCheck = validateEmail(req.body.email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    nextEmail = emailCheck.value;
  }

  let nextFullName = existing.full_name;
  if (req.body?.full_name !== undefined) {
    const nameCheck = validateFullName(req.body.full_name);
    if (!nameCheck.ok) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }
    nextFullName = nameCheck.value;
  }

  let nextRole = existing.role;
  if (req.body?.role !== undefined) {
    if (req.body.role !== 'admin' && req.body.role !== 'teacher') {
      res.status(400).json({ error: "Peran harus 'admin' atau 'teacher'." });
      return;
    }
    nextRole = req.body.role;
  }

  let nextActive = existing.is_active;
  if (req.body?.is_active !== undefined) {
    nextActive = req.body.is_active ? 1 : 0;
  }

  // Prevent locking out the last active admin or self-demotion
  if (userId === req.staffUser!.id && (nextActive === 0 || nextRole !== 'admin')) {
    res.status(400).json({ error: 'Anda tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.' });
    return;
  }

  if (existing.role === 'admin' && (nextRole !== 'admin' || nextActive === 0)) {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1")
      .get() as { count: number };
    if (activeAdmins.count <= 1) {
      res.status(400).json({ error: 'Minimal harus ada 1 akun Admin yang aktif.' });
      return;
    }
  }

  let passwordSql = '';
  const params: Array<string | number> = [nextEmail, nextFullName, nextRole, nextActive];

  if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
    const pwdCheck = validatePassword(req.body.password);
    if (!pwdCheck.ok) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }
    passwordSql = ', password_hash = ?';
    params.push(hashPassword(pwdCheck.value));
  }

  params.push(userId);

  try {
    db.prepare(
      `UPDATE users
       SET email = ?, full_name = ?, role = ?, is_active = ? ${passwordSql}, updated_at = datetime('now')
       WHERE id = ?`
    ).run(...params);

    const updated = db
      .prepare(
        `SELECT id, username, email, full_name, role, is_active, created_at, updated_at
         FROM users WHERE id = ?`
      )
      .get(userId);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: userId,
      details: { role: nextRole, is_active: nextActive },
      ipAddress: getClientIp(req),
    });

    res.json({ user: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE')) {
      res.status(409).json({ error: 'Email sudah digunakan oleh akun lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui akun pengguna.' });
  }
});

router.delete('/:id', (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'ID pengguna tidak valid.' });
    return;
  }

  if (userId === req.staffUser!.id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }

  const db = getDb();
  const target = db
    .prepare('SELECT id, username, role FROM users WHERE id = ?')
    .get(userId) as { id: number; username: string; role: 'admin' | 'teacher' } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }

  if (target.role === 'admin') {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1")
      .get() as { count: number };
    if (activeAdmins.count <= 1) {
      res.status(400).json({ error: 'Minimal harus tersisa 1 Admin aktif.' });
      return;
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'USER_DELETED',
    resourceType: 'user',
    resourceId: userId,
    details: { deletedUsername: target.username, role: target.role },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

export default router;
