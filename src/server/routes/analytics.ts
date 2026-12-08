import { Router } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import { requireRole, requireStaffAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getClientIp, sanitizePlainText } from '../security/validation.ts';

const router = Router();

router.get('/health', (_req, res) => {
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    res.json({
      status: 'ok',
      service: 'myexam-server',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: 'error', service: 'myexam-server' });
  }
});

const staffGuard = [requireStaffAuth, requireRole('admin', 'teacher')];

router.get('/overview', ...staffGuard, (_req, res) => {
  const db = getDb();
  const stats = {
    activeRooms: (
      db.prepare("SELECT COUNT(*) AS c FROM exam_rooms WHERE status = 'active'").get() as { c: number }
    ).c,
    totalRooms: (db.prepare('SELECT COUNT(*) AS c FROM exam_rooms').get() as { c: number }).c,
    totalQuestions: (db.prepare('SELECT COUNT(*) AS c FROM questions').get() as { c: number }).c,
    totalStudents: (db.prepare('SELECT COUNT(*) AS c FROM students WHERE is_active = 1').get() as { c: number }).c,
    activeSessions: (
      db.prepare("SELECT COUNT(*) AS c FROM exam_sessions WHERE status = 'in_progress'").get() as { c: number }
    ).c,
    flaggedSessions: (
      db
        .prepare("SELECT COUNT(*) AS c FROM exam_sessions WHERE status = 'in_progress' AND violation_count > 0")
        .get() as { c: number }
    ).c,
    submittedToday: (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM exam_sessions WHERE status IN ('submitted', 'force_submitted')"
        )
        .get() as { c: number }
    ).c,
  };

  const recentAudit = db
    .prepare(
      `SELECT id, actor_type, actor_username, action, resource_type, resource_id, ip_address, created_at
       FROM audit_logs
       ORDER BY id DESC
       LIMIT 8`
    )
    .all();

  res.json({ stats, recentAudit });
});

router.get('/results', ...staffGuard, (req, res) => {
  const db = getDb();
  const examRoomId = req.query.exam_room_id ? Number(req.query.exam_room_id) : null;
  const subjectId = req.query.subject_id ? Number(req.query.subject_id) : null;
  const studentId = req.query.student_id ? Number(req.query.student_id) : null;

  let sql = `
    SELECT es.id, es.exam_room_id, es.student_id, es.status, es.started_at, es.submitted_at,
      es.violation_count, es.score, es.max_score, es.correct_count, es.total_questions,
      st.nisn, st.username AS student_username, st.full_name AS student_name, st.class_name,
      er.title AS room_title, er.room_token, er.show_result,
      s.id AS subject_id, s.code AS subject_code, s.name AS subject_name
    FROM exam_sessions es
    JOIN students st ON st.id = es.student_id
    JOIN exam_rooms er ON er.id = es.exam_room_id
    JOIN subjects s ON s.id = er.subject_id
    WHERE es.status IN ('submitted', 'force_submitted')
  `;
  const params: number[] = [];

  if (examRoomId && Number.isInteger(examRoomId)) {
    sql += ' AND es.exam_room_id = ?';
    params.push(examRoomId);
  }
  if (subjectId && Number.isInteger(subjectId)) {
    sql += ' AND s.id = ?';
    params.push(subjectId);
  }
  if (studentId && Number.isInteger(studentId)) {
    sql += ' AND st.id = ?';
    params.push(studentId);
  }
  sql += ' ORDER BY es.submitted_at DESC';

  const results = db.prepare(sql).all(...params);
  res.json({ results });
});

router.delete('/results/:sessionId', requireStaffAuth, requireRole('admin'), (req, res) => {
  const sessionId = Number(req.params.sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    res.status(400).json({ error: 'ID hasil sesi tidak valid.' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare(
      `SELECT es.id, es.score, es.exam_room_id, st.username AS student_username
       FROM exam_sessions es JOIN students st ON st.id = es.student_id
       WHERE es.id = ?`
    )
    .get(sessionId) as
    | { id: number; score: number | null; exam_room_id: number; student_username: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Data hasil ujian tidak ditemukan.' });
    return;
  }

  db.prepare('DELETE FROM exam_sessions WHERE id = ?').run(sessionId);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'EXAM_RESULT_DELETED',
    resourceType: 'exam_session',
    resourceId: sessionId,
    details: {
      student_username: existing.student_username,
      previous_score: existing.score,
      exam_room_id: existing.exam_room_id,
    },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

router.get('/analytics/item-analysis', ...staffGuard, (req, res) => {
  const db = getDb();
  const examRoomId = req.query.exam_room_id ? Number(req.query.exam_room_id) : null;
  const subjectId = req.query.subject_id ? Number(req.query.subject_id) : null;

  let qSql = `
    SELECT q.id, q.exam_room_id, q.subject_id, q.question_type, q.prompt, q.options_json, q.correct_answer_json, q.points,
      s.name AS subject_name, er.title AS room_title
    FROM questions q
    JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN exam_rooms er ON er.id = q.exam_room_id
    WHERE 1=1
  `;
  const qParams: number[] = [];
  if (examRoomId && Number.isInteger(examRoomId)) {
    qSql += ' AND q.exam_room_id = ?';
    qParams.push(examRoomId);
  }
  if (subjectId && Number.isInteger(subjectId)) {
    qSql += ' AND q.subject_id = ?';
    qParams.push(subjectId);
  }
  qSql += ' ORDER BY q.exam_room_id ASC, q.order_index ASC';

  const questions = db.prepare(qSql).all(...qParams) as Array<{
    id: number;
    exam_room_id: number | null;
    subject_id: number;
    question_type: string;
    prompt: string;
    options_json: string;
    correct_answer_json: string;
    points: number;
    subject_name: string;
    room_title: string | null;
  }>;

  const sessions = db
    .prepare(
      `SELECT exam_room_id, answers_json
       FROM exam_sessions
       WHERE status IN ('submitted', 'force_submitted')`
    )
    .all() as Array<{ exam_room_id: number; answers_json: string }>;

  const analysis = questions.map((q) => {
    const expected = (JSON.parse(q.correct_answer_json) as string[]).slice().sort();
    const relevantSessions = sessions.filter((s) => s.exam_room_id === q.exam_room_id);

    let totalAttempts = 0;
    let correctAttempts = 0;
    const optionCounts: Record<string, number> = {};

    for (const s of relevantSessions) {
      const answers = JSON.parse(s.answers_json || '{}') as Record<string, string[]>;
      const picked = answers[String(q.id)];
      if (Array.isArray(picked) && picked.length > 0) {
        totalAttempts += 1;
        for (const optId of picked) {
          optionCounts[optId] = (optionCounts[optId] || 0) + 1;
        }
        const sortedPicked = Array.from(new Set(picked)).sort();
        if (
          sortedPicked.length === expected.length &&
          sortedPicked.every((v, idx) => v === expected[idx])
        ) {
          correctAttempts += 1;
        }
      }
    }

    const correctRate = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;
    let difficulty = 'Belum Ada Data';
    if (totalAttempts > 0) {
      if (correctRate >= 75) difficulty = 'Mudah';
      else if (correctRate >= 40) difficulty = 'Sedang';
      else difficulty = 'Sulit';
    }

    return {
      question_id: q.id,
      exam_room_id: q.exam_room_id,
      room_title: q.room_title,
      subject_name: q.subject_name,
      question_type: q.question_type,
      prompt: q.prompt,
      correct_answer: expected,
      total_attempts: totalAttempts,
      correct_attempts: correctAttempts,
      correct_rate_pct: correctRate,
      difficulty,
      option_counts: optionCounts,
    };
  });

  res.json({ items: analysis });
});

router.get('/audit-logs', ...staffGuard, (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 100)));
  const actorType = typeof req.query.actor_type === 'string' ? req.query.actor_type : '';

  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params: Array<string | number> = [];
  if (actorType === 'staff' || actorType === 'student' || actorType === 'system') {
    sql += ' AND actor_type = ?';
    params.push(actorType);
  }
  sql += ' ORDER BY id DESC LIMIT ?';
  params.push(limit);

  const logs = db.prepare(sql).all(...params);
  res.json({ logs });
});

router.get('/settings/access-key', ...staffGuard, (_req, res) => {
  const db = getDb();
  const settings = db
    .prepare(
      'SELECT school_name, domain_url, access_key, whitelist_submitted_at, updated_at FROM school_settings WHERE id = 1'
    )
    .get() as
    | {
        school_name: string;
        domain_url: string;
        access_key: string;
        whitelist_submitted_at: string | null;
        updated_at: string;
      }
    | undefined;

  res.json({
    settings: settings ?? {
      school_name: '',
      domain_url: '',
      access_key: '',
      whitelist_submitted_at: null,
      updated_at: '',
    },
  });
});

router.put('/settings/access-key', ...staffGuard, (req, res) => {
  const schoolName = sanitizePlainText(req.body?.school_name, 140);
  const rawDomainUrl = sanitizePlainText(req.body?.domain_url, 240);
  const accessKey = sanitizePlainText(req.body?.access_key, 64);
  const markSubmitted = req.body?.mark_submitted === true;

  if (schoolName.length < 3) {
    res.status(400).json({ error: 'Nama sekolah minimal 3 karakter.' });
    return;
  }
  if (rawDomainUrl.length < 4) {
    res.status(400).json({ error: 'Domain / URL / IP server sekolah wajib diisi.' });
    return;
  }
  if (accessKey.length < 4 || !/^[a-zA-Z0-9._-]+$/.test(accessKey)) {
    res.status(400).json({
      error: 'Kode akses harus 4–64 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }

  const db = getDb();
  db.prepare(
    `UPDATE school_settings
     SET school_name = ?,
         domain_url = ?,
         access_key = ?,
         whitelist_submitted_at = CASE WHEN ? = 1 THEN datetime('now') ELSE whitelist_submitted_at END,
         updated_by = ?,
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(schoolName, rawDomainUrl, accessKey, markSubmitted ? 1 : 0, req.staffUser!.id);

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: markSubmitted ? 'WHITELIST_AND_ACCESS_KEY_SUBMITTED' : 'ACCESS_KEY_UPDATED',
    resourceType: 'school_settings',
    resourceId: 1,
    details: { school_name: schoolName, domain_url: rawDomainUrl },
    ipAddress: getClientIp(req),
  });

  const updated = db
    .prepare(
      'SELECT school_name, domain_url, access_key, whitelist_submitted_at, updated_at FROM school_settings WHERE id = 1'
    )
    .get();

  res.json({ settings: updated });
});

const relayRateLimiter = createRateLimiter({
  name: 'whitelist-relay',
  windowMs: 60 * 1000,
  maxRequests: 5,
});

const FORMSUBMIT_TARGET_URL = 'https://formsubmit.co/ajax/deandrisiburian@gmail.com';

router.post('/settings/relay-whitelist', ...staffGuard, relayRateLimiter, async (req, res) => {
  const schoolName = sanitizePlainText(req.body?.school_name, 140);
  const domainUrl = sanitizePlainText(req.body?.domain_url, 240);
  const accessKey = sanitizePlainText(req.body?.access_key, 64);

  if (schoolName.length < 3 || domainUrl.length < 4 || accessKey.length < 4) {
    res.status(400).json({ error: 'Nama sekolah, domain/URL, dan kode akses wajib valid.' });
    return;
  }

  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || 'localhost';
  const proto = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol || 'https';
  const originUrl = `${proto}://${host}`;

  try {
    const upstream = await fetch(FORMSUBMIT_TARGET_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: originUrl,
        Referer: `${originUrl}/`,
      },
      body: JSON.stringify({
        nama_sekolah: schoolName,
        domain_url_server: domainUrl,
        kode_akses: accessKey,
        _subject: `[MyExam Whitelist] ${schoolName}`,
        _template: 'table',
        _captcha: 'false',
        _url: originUrl,
      }),
    });

    const data = (await upstream.json().catch(() => ({}))) as {
      success?: string | boolean;
      message?: string;
    };

    if (!upstream.ok || (data.success !== 'true' && data.success !== true)) {
      res.status(502).json({
        error:
          data.message ||
          'FormSubmit.co belum mengonfirmasi pengiriman. Pastikan email penerima sudah diaktivasi di FormSubmit.co.',
      });
      return;
    }

    res.json({ ok: true, message: data.message || 'Terkirim via FormSubmit.co' });
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? `Server gagal menghubungi FormSubmit.co: ${err.message}`
          : 'Server gagal menghubungi FormSubmit.co.',
    });
  }
});

export default router;
