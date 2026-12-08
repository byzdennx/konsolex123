import { Router } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import { requireRole, requireStaffAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  generateRoomToken,
  getClientIp,
  hashPassword,
  INPUT_LIMITS,
  sanitizePlainText,
  validateFullName,
  validatePassword,
  validateQuestionType,
  validateUsername,
  type QuestionType,
} from '../security/validation.ts';

const router = Router();

const bulkRateLimiter = createRateLimiter({
  name: 'bulk-import',
  windowMs: 60 * 1000,
  maxRequests: 15,
});

const staffGuard = [requireStaffAuth, requireRole('admin', 'teacher')];

// ============================================================================
// SUBJECTS
// ============================================================================

router.get('/subjects', ...staffGuard, (_req, res) => {
  const db = getDb();
  const subjects = db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM exam_rooms r WHERE r.subject_id = s.id) AS room_count,
        (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id) AS question_count
       FROM subjects s
       ORDER BY s.name ASC`
    )
    .all();
  res.json({ subjects });
});

router.post('/subjects', ...staffGuard, (req, res) => {
  const code = sanitizePlainText(req.body?.code, INPUT_LIMITS.SUBJECT_CODE_MAX).toUpperCase();
  const name = sanitizePlainText(req.body?.name, INPUT_LIMITS.SUBJECT_NAME_MAX);
  const gradeLevel = sanitizePlainText(req.body?.grade_level, 40) || 'Umum';

  if (code.length < 2 || !/^[A-Z0-9._-]+$/.test(code)) {
    res.status(400).json({ error: 'Kode mata pelajaran harus 2–24 karakter alfanumerik/tanda hubung.' });
    return;
  }
  if (name.length < 2) {
    res.status(400).json({ error: 'Nama mata pelajaran minimal 2 karakter.' });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare('INSERT INTO subjects (code, name, grade_level, created_by) VALUES (?, ?, ?, ?)')
      .run(code, name, gradeLevel, req.staffUser!.id);
    const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(info.lastInsertRowid);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'SUBJECT_CREATED',
      resourceType: 'subject',
      resourceId: Number(info.lastInsertRowid),
      details: { code, name },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ subject });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: `Kode mata pelajaran ${code} sudah ada.` });
      return;
    }
    res.status(500).json({ error: 'Gagal menyimpan mata pelajaran.' });
  }
});

router.delete('/subjects/:id', requireStaffAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID mata pelajaran tidak valid.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, code, name FROM subjects WHERE id = ?').get(id) as
    | { id: number; code: string; name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }
  db.prepare('DELETE FROM subjects WHERE id = ?').run(id);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'SUBJECT_DELETED',
    resourceType: 'subject',
    resourceId: id,
    details: { code: existing.code, name: existing.name },
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// ============================================================================
// EXAM ROOMS
// ============================================================================

router.get('/exam-rooms', ...staffGuard, (_req, res) => {
  const db = getDb();
  const rooms = db
    .prepare(
      `SELECT r.*,
        COALESCE(s.code, 'SIMULASI') AS subject_code,
        COALESCE(s.name, 'Semua Mata Pelajaran') AS subject_name,
        COALESCE(s.grade_level, 'Simulasi') AS subject_grade,
        CASE
          WHEN r.is_simulation = 1 THEN (
            SELECT COUNT(*) FROM questions q WHERE q.question_type = r.simulation_question_type
          )
          ELSE (
            SELECT COUNT(*) FROM questions q WHERE q.exam_room_id = r.id
          )
        END AS question_count,
        (SELECT COUNT(*) FROM exam_sessions es WHERE es.exam_room_id = r.id) AS session_count
       FROM exam_rooms r
       LEFT JOIN subjects s ON s.id = r.subject_id
       ORDER BY r.is_simulation DESC, r.id ASC`
    )
    .all();
  res.json({ rooms });
});

router.post('/exam-rooms', ...staffGuard, (req, res) => {
  const subjectId = Number(req.body?.subject_id);
  const title = sanitizePlainText(req.body?.title, INPUT_LIMITS.ROOM_TITLE_MAX);
  const durationMinutes = Number(req.body?.duration_minutes ?? 60);
  const showResult = req.body?.show_result === true || req.body?.show_result === 1 ? 1 : 0;
  const shuffleQuestions = req.body?.shuffle_questions === false || req.body?.shuffle_questions === 0 ? 0 : 1;
  const maxViolations = Math.min(20, Math.max(1, Number(req.body?.max_violations ?? 3)));
  const status =
    req.body?.status === 'active' || req.body?.status === 'closed' ? req.body.status : 'draft';

  const scheduledStart = sanitizePlainText(req.body?.scheduled_start, 40) || new Date().toISOString();
  const scheduledEnd =
    sanitizePlainText(req.body?.scheduled_end, 40) ||
    new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    res.status(400).json({ error: 'Mata pelajaran wajib dipilih.' });
    return;
  }
  if (title.length < 3) {
    res.status(400).json({ error: 'Judul ruang ujian minimal 3 karakter.' });
    return;
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 360) {
    res.status(400).json({ error: 'Durasi ujian harus antara 5 hingga 360 menit.' });
    return;
  }

  let roomToken = sanitizePlainText(req.body?.room_token, 10).toUpperCase();
  if (!roomToken) {
    roomToken = generateRoomToken();
  } else if (!/^[A-Z0-9]{4,10}$/.test(roomToken)) {
    res.status(400).json({ error: 'Token ruangan harus 4–10 karakter huruf kapital atau angka.' });
    return;
  }

  const db = getDb();
  const subjectExists = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
  if (!subjectExists) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO exam_rooms (
          subject_id, title, room_token, scheduled_start, scheduled_end,
          duration_minutes, show_result, shuffle_questions, max_violations, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        subjectId,
        title,
        roomToken,
        scheduledStart,
        scheduledEnd,
        durationMinutes,
        showResult,
        shuffleQuestions,
        maxViolations,
        status,
        req.staffUser!.id
      );

    const room = db
      .prepare(
        `SELECT r.*, s.code AS subject_code, s.name AS subject_name, s.grade_level AS subject_grade
         FROM exam_rooms r JOIN subjects s ON s.id = r.subject_id
         WHERE r.id = ?`
      )
      .get(info.lastInsertRowid);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'EXAM_ROOM_CREATED',
      resourceType: 'exam_room',
      resourceId: Number(info.lastInsertRowid),
      details: { title, room_token: roomToken, show_result: showResult },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ room });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: `Token ruangan ${roomToken} sudah digunakan.` });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat ruang ujian.' });
  }
});

router.patch('/exam-rooms/:id', ...staffGuard, (req, res) => {
  const roomId = Number(req.params.id);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    res.status(400).json({ error: 'ID ruang ujian tidak valid.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM exam_rooms WHERE id = ?').get(roomId) as
    | {
        id: number;
        title: string;
        room_token: string;
        scheduled_start: string;
        scheduled_end: string;
        duration_minutes: number;
        show_result: number;
        shuffle_questions: number;
        max_violations: number;
        status: string;
        is_simulation: number;
        simulation_question_type: string | null;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Ruang ujian tidak ditemukan.' });
    return;
  }

  const title =
    req.body?.title !== undefined
      ? sanitizePlainText(req.body.title, INPUT_LIMITS.ROOM_TITLE_MAX)
      : existing.title;
  const durationMinutes =
    req.body?.duration_minutes !== undefined
      ? Number(req.body.duration_minutes)
      : existing.duration_minutes;
  const showResult =
    req.body?.show_result !== undefined
      ? req.body.show_result === true || req.body.show_result === 1
        ? 1
        : 0
      : existing.show_result;
  const shuffleQuestions =
    req.body?.shuffle_questions !== undefined
      ? req.body.shuffle_questions === true || req.body.shuffle_questions === 1
        ? 1
        : 0
      : existing.shuffle_questions;
  const maxViolations =
    req.body?.max_violations !== undefined
      ? Math.min(20, Math.max(1, Number(req.body.max_violations)))
      : existing.max_violations;
  const status =
    req.body?.status === 'draft' || req.body?.status === 'active' || req.body?.status === 'closed'
      ? req.body.status
      : existing.status;
  const roomToken =
    existing.is_simulation === 1
      ? existing.room_token
      : req.body?.regenerate_token
        ? generateRoomToken()
        : existing.room_token;
  const scheduledStart =
    req.body?.scheduled_start !== undefined
      ? sanitizePlainText(req.body.scheduled_start, 40)
      : existing.scheduled_start;
  const scheduledEnd =
    req.body?.scheduled_end !== undefined
      ? sanitizePlainText(req.body.scheduled_end, 40)
      : existing.scheduled_end;

  if (title.length < 3 || !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 360) {
    res.status(400).json({ error: 'Judul minimal 3 karakter dan durasi 5–360 menit.' });
    return;
  }

  db.prepare(
    `UPDATE exam_rooms
     SET title = ?, room_token = ?, scheduled_start = ?, scheduled_end = ?,
         duration_minutes = ?, show_result = ?, shuffle_questions = ?,
         max_violations = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    title,
    roomToken,
    scheduledStart,
    scheduledEnd,
    durationMinutes,
    showResult,
    shuffleQuestions,
    maxViolations,
    status,
    roomId
  );

  const updated = db
    .prepare(
      `SELECT r.*,
        COALESCE(s.code, 'SIMULASI') AS subject_code,
        COALESCE(s.name, 'Semua Mata Pelajaran') AS subject_name,
        COALESCE(s.grade_level, 'Simulasi') AS subject_grade,
        CASE
          WHEN r.is_simulation = 1 THEN (
            SELECT COUNT(*) FROM questions q WHERE q.question_type = r.simulation_question_type
          )
          ELSE (
            SELECT COUNT(*) FROM questions q WHERE q.exam_room_id = r.id
          )
        END AS question_count,
        (SELECT COUNT(*) FROM exam_sessions es WHERE es.exam_room_id = r.id) AS session_count
       FROM exam_rooms r
       LEFT JOIN subjects s ON s.id = r.subject_id
       WHERE r.id = ?`
    )
    .get(roomId);

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'EXAM_ROOM_UPDATED',
    resourceType: 'exam_room',
    resourceId: roomId,
    details: { status, show_result: showResult, room_token: roomToken },
    ipAddress: getClientIp(req),
  });

  res.json({ room: updated });
});

router.delete('/exam-rooms/:id', requireStaffAuth, requireRole('admin'), (req, res) => {
  const roomId = Number(req.params.id);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    res.status(400).json({ error: 'ID ruang ujian tidak valid.' });
    return;
  }
  const db = getDb();
  const room = db
    .prepare('SELECT id, title, room_token, is_simulation FROM exam_rooms WHERE id = ?')
    .get(roomId) as
    | { id: number; title: string; room_token: string; is_simulation: number }
    | undefined;
  if (!room) {
    res.status(404).json({ error: 'Ruang ujian tidak ditemukan.' });
    return;
  }
  if (room.is_simulation === 1) {
    res.status(403).json({
      error: 'Ruang ujian simulasi bersifat permanen dan tidak dapat dihapus.',
    });
    return;
  }

  db.prepare('DELETE FROM exam_rooms WHERE id = ?').run(roomId);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'EXAM_ROOM_DELETED',
    resourceType: 'exam_room',
    resourceId: roomId,
    details: { title: room.title, room_token: room.room_token },
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// ============================================================================
// QUESTION BANK (OBJECTIVE ONLY + BULK IMPORT)
// ============================================================================

function normalizeQuestionPayload(body: Record<string, unknown>):
  | {
      ok: true;
      data: {
        subjectId: number;
        examRoomId: number | null;
        questionType: QuestionType;
        prompt: string;
        options: Array<{ id: string; text: string }>;
        correctAnswer: string[];
        points: number;
      };
    }
  | { ok: false; error: string } {
  const typeCheck = validateQuestionType(body.question_type);
  if (!typeCheck.ok) {
    return { ok: false, error: typeCheck.error };
  }

  const subjectId = Number(body.subject_id);
  const examRoomId = body.exam_room_id ? Number(body.exam_room_id) : null;
  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    return { ok: false, error: 'subject_id wajib valid.' };
  }
  if (examRoomId !== null && (!Number.isInteger(examRoomId) || examRoomId <= 0)) {
    return { ok: false, error: 'exam_room_id tidak valid.' };
  }

  const prompt = sanitizePlainText(body.prompt, INPUT_LIMITS.PROMPT_MAX);
  if (prompt.length < 5) {
    return { ok: false, error: 'Pertanyaan minimal 5 karakter.' };
  }

  const pointsRaw = Number(body.points ?? 10);
  const points = Number.isFinite(pointsRaw) && pointsRaw > 0 && pointsRaw <= 1000 ? pointsRaw : 10;

  let options: Array<{ id: string; text: string }> = [];
  if (typeCheck.value === 'true_false') {
    options = [
      { id: 'true', text: 'Benar' },
      { id: 'false', text: 'Salah' },
    ];
  } else {
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 8) {
      return { ok: false, error: 'Pilihan jawaban harus berupa array 2–8 opsi.' };
    }
    const seenIds = new Set<string>();
    for (let i = 0; i < body.options.length; i++) {
      const opt = body.options[i] as { id?: unknown; text?: unknown };
      const id = sanitizePlainText(String(opt?.id ?? String.fromCharCode(65 + i)), 12);
      const text = sanitizePlainText(opt?.text, INPUT_LIMITS.OPTION_TEXT_MAX);
      if (!id || !text || seenIds.has(id)) {
        return { ok: false, error: `Opsi ke-${i + 1} tidak valid atau duplikat.` };
      }
      seenIds.add(id);
      options.push({ id, text });
    }
  }

  if (!Array.isArray(body.correct_answer) || body.correct_answer.length === 0) {
    return { ok: false, error: 'Kunci jawaban (correct_answer array) wajib diisi.' };
  }

  const validOptionIds = new Set(options.map((o) => o.id));
  const correctAnswer = Array.from(
    new Set(
      body.correct_answer
        .map((ans) => sanitizePlainText(String(ans), 12))
        .filter((ans) => validOptionIds.has(ans))
    )
  );

  if (correctAnswer.length === 0) {
    return { ok: false, error: 'Kunci jawaban tidak cocok dengan ID opsi yang tersedia.' };
  }
  if (typeCheck.value !== 'complex_multiple_choice' && correctAnswer.length > 1) {
    return {
      ok: false,
      error: 'Tipe soal Pilihan Ganda / Benar-Salah hanya boleh memiliki tepat 1 kunci jawaban.',
    };
  }

  return {
    ok: true,
    data: {
      subjectId,
      examRoomId,
      questionType: typeCheck.value,
      prompt,
      options,
      correctAnswer,
      points,
    },
  };
}

router.get('/questions', ...staffGuard, (req, res) => {
  const db = getDb();
  const roomId = req.query.exam_room_id ? Number(req.query.exam_room_id) : null;
  const subjectId = req.query.subject_id ? Number(req.query.subject_id) : null;

  let sql = `
    SELECT q.*, s.name AS subject_name, s.code AS subject_code, r.title AS room_title
    FROM questions q
    JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN exam_rooms r ON r.id = q.exam_room_id
    WHERE 1=1
  `;
  const params: Array<number | string> = [];

  if (roomId && Number.isInteger(roomId)) {
    const targetRoom = db
      .prepare('SELECT id, is_simulation, simulation_question_type FROM exam_rooms WHERE id = ?')
      .get(roomId) as
      | { id: number; is_simulation: number; simulation_question_type: string | null }
      | undefined;
    if (targetRoom?.is_simulation === 1 && targetRoom.simulation_question_type) {
      sql += ' AND q.question_type = ?';
      params.push(targetRoom.simulation_question_type);
    } else {
      sql += ' AND q.exam_room_id = ?';
      params.push(roomId);
    }
  }
  if (subjectId && Number.isInteger(subjectId)) {
    sql += ' AND q.subject_id = ?';
    params.push(subjectId);
  }
  sql += ' ORDER BY q.exam_room_id ASC, q.order_index ASC, q.id DESC';

  const rows = db.prepare(sql).all(...params) as Array<{
    id: number;
    subject_id: number;
    exam_room_id: number | null;
    question_type: QuestionType;
    prompt: string;
    options_json: string;
    correct_answer_json: string;
    points: number;
    order_index: number;
    subject_name: string;
    subject_code: string;
    room_title: string | null;
    created_at: string;
  }>;

  const questions = rows.map((row) => ({
    ...row,
    options: JSON.parse(row.options_json),
    correct_answer: JSON.parse(row.correct_answer_json),
  }));

  res.json({ questions });
});

router.post('/questions', ...staffGuard, (req, res) => {
  const parsed = normalizeQuestionPayload(req.body ?? {});
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const db = getDb();
  const { subjectId, examRoomId, questionType, prompt, options, correctAnswer, points } = parsed.data;

  const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
  if (!subject) {
    res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
    return;
  }
  if (examRoomId !== null) {
    const room = db.prepare('SELECT id FROM exam_rooms WHERE id = ?').get(examRoomId);
    if (!room) {
      res.status(404).json({ error: 'Ruang ujian tidak ditemukan.' });
      return;
    }
  }

  const maxOrderRow = db
    .prepare('SELECT COALESCE(MAX(order_index), 0) AS max_order FROM questions WHERE exam_room_id IS ?')
    .get(examRoomId) as { max_order: number };

  const info = db
    .prepare(
      `INSERT INTO questions (
        subject_id, exam_room_id, question_type, prompt, options_json, correct_answer_json,
        points, order_index, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      subjectId,
      examRoomId,
      questionType,
      prompt,
      JSON.stringify(options),
      JSON.stringify(correctAnswer),
      points,
      maxOrderRow.max_order + 1,
      req.staffUser!.id
    );

  const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(info.lastInsertRowid) as {
    id: number;
    options_json: string;
    correct_answer_json: string;
  };

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'QUESTION_CREATED',
    resourceType: 'question',
    resourceId: Number(info.lastInsertRowid),
    details: { question_type: questionType, exam_room_id: examRoomId },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    question: {
      ...created,
      options,
      correct_answer: correctAnswer,
    },
  });
});

router.patch('/questions/:id', ...staffGuard, (req, res) => {
  const questionId = Number(req.params.id);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    res.status(400).json({ error: 'ID soal tidak valid.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId) as
    | {
        id: number;
        subject_id: number;
        exam_room_id: number | null;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Soal tidak ditemukan.' });
    return;
  }

  const parsed = normalizeQuestionPayload({
    subject_id: req.body?.subject_id ?? existing.subject_id,
    exam_room_id: req.body?.exam_room_id !== undefined ? req.body.exam_room_id : existing.exam_room_id,
    ...req.body,
  });
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const { subjectId, examRoomId, questionType, prompt, options, correctAnswer, points } = parsed.data;
  db.prepare(
    `UPDATE questions
     SET subject_id = ?, exam_room_id = ?, question_type = ?, prompt = ?,
         options_json = ?, correct_answer_json = ?, points = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    subjectId,
    examRoomId,
    questionType,
    prompt,
    JSON.stringify(options),
    JSON.stringify(correctAnswer),
    points,
    questionId
  );

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'QUESTION_UPDATED',
    resourceType: 'question',
    resourceId: questionId,
    details: { question_type: questionType, exam_room_id: examRoomId },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

router.delete('/questions/:id', ...staffGuard, (req, res) => {
  const questionId = Number(req.params.id);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    res.status(400).json({ error: 'ID soal tidak valid.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, exam_room_id FROM questions WHERE id = ?').get(questionId) as
    | { id: number; exam_room_id: number | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Soal tidak ditemukan.' });
    return;
  }

  db.prepare('DELETE FROM questions WHERE id = ?').run(questionId);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'QUESTION_DELETED',
    resourceType: 'question',
    resourceId: questionId,
    details: { exam_room_id: existing.exam_room_id },
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

/**
 * Bulk Import Questions from frontend Excel/CSV JSON payload
 */
router.post('/questions/bulk', ...staffGuard, bulkRateLimiter, (req, res) => {
  const items = req.body?.questions;
  const defaultSubjectId = req.body?.subject_id ? Number(req.body.subject_id) : null;
  const defaultExamRoomId = req.body?.exam_room_id ? Number(req.body.exam_room_id) : null;

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Payload harus berisi array questions minimal 1 item.' });
    return;
  }
  if (items.length > INPUT_LIMITS.BULK_MAX_ITEMS) {
    res.status(400).json({
      error: `Maksimal ${INPUT_LIMITS.BULK_MAX_ITEMS} soal per batch import.`,
    });
    return;
  }

  const db = getDb();
  const validRows: Array<{
    subjectId: number;
    examRoomId: number | null;
    questionType: QuestionType;
    prompt: string;
    options: Array<{ id: string; text: string }>;
    correctAnswer: string[];
    points: number;
  }> = [];
  const errors: Array<{ row: number; reason: string }> = [];

  for (let i = 0; i < items.length; i++) {
    const raw = items[i] as Record<string, unknown>;
    const normalized = normalizeQuestionPayload({
      ...raw,
      subject_id: raw.subject_id ?? defaultSubjectId,
      exam_room_id: raw.exam_room_id ?? defaultExamRoomId,
    });
    if (!normalized.ok) {
      errors.push({ row: i + 1, reason: normalized.error });
    } else {
      validRows.push(normalized.data);
    }
  }

  if (validRows.length === 0) {
    res.status(400).json({
      error: 'Tidak ada soal valid yang dapat diimpor.',
      inserted: 0,
      skipped: errors.length,
      errors,
    });
    return;
  }

  let inserted = 0;
  const insertStmt = db.prepare(
    `INSERT INTO questions (
      subject_id, exam_room_id, question_type, prompt, options_json, correct_answer_json,
      points, order_index, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    let orderCounter = 1;
    for (const row of validRows) {
      const subjectOk = db.prepare('SELECT id FROM subjects WHERE id = ?').get(row.subjectId);
      if (!subjectOk) {
        errors.push({ row: orderCounter, reason: `Subject ID ${row.subjectId} tidak ditemukan.` });
        continue;
      }
      insertStmt.run(
        row.subjectId,
        row.examRoomId,
        row.questionType,
        row.prompt,
        JSON.stringify(row.options),
        JSON.stringify(row.correctAnswer),
        row.points,
        orderCounter++,
        req.staffUser!.id
      );
      inserted += 1;
    }
  });
  tx();

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'QUESTIONS_BULK_IMPORTED',
    resourceType: 'question',
    details: { inserted, skipped: errors.length, exam_room_id: defaultExamRoomId },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    inserted,
    skipped: errors.length,
    errors,
  });
});

// ============================================================================
// STUDENTS & BULK STUDENT IMPORT
// ============================================================================

router.get('/students', ...staffGuard, (_req, res) => {
  const db = getDb();
  const students = db
    .prepare(
      `SELECT id, nisn, username, full_name, class_name, is_active, created_at
       FROM students
       ORDER BY class_name ASC, full_name ASC`
    )
    .all();
  res.json({ students });
});

router.post('/students', ...staffGuard, (req, res) => {
  const nisn = sanitizePlainText(req.body?.nisn, INPUT_LIMITS.NISN_MAX);
  const usernameCheck = validateUsername(req.body?.username);
  const nameCheck = validateFullName(req.body?.full_name);
  const className = sanitizePlainText(req.body?.class_name, INPUT_LIMITS.CLASS_NAME_MAX);
  const passwordCheck = validatePassword(req.body?.password);

  if (nisn.length < 4 || !/^[a-zA-Z0-9-]+$/.test(nisn)) {
    res.status(400).json({ error: 'NISN harus 4–30 karakter alfanumerik.' });
    return;
  }
  if (!usernameCheck.ok) {
    res.status(400).json({ error: usernameCheck.error });
    return;
  }
  if (!nameCheck.ok) {
    res.status(400).json({ error: nameCheck.error });
    return;
  }
  if (className.length < 1) {
    res.status(400).json({ error: 'Kelas wajib diisi.' });
    return;
  }
  if (!passwordCheck.ok) {
    res.status(400).json({ error: passwordCheck.error });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare(
        `INSERT INTO students (nisn, username, full_name, class_name, password_hash, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(nisn, usernameCheck.value, nameCheck.value, className, hashPassword(passwordCheck.value));

    const student = db
      .prepare('SELECT id, nisn, username, full_name, class_name, is_active, created_at FROM students WHERE id = ?')
      .get(info.lastInsertRowid);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'STUDENT_CREATED',
      resourceType: 'student',
      resourceId: Number(info.lastInsertRowid),
      details: { nisn, username: usernameCheck.value, class_name: className },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ student });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'NISN atau username peserta sudah terdaftar.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menambahkan peserta.' });
  }
});

router.patch('/students/:id', ...staffGuard, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID peserta tidak valid.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as
    | { id: number; is_active: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    return;
  }
  const nextActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
  db.prepare('UPDATE students SET is_active = ? WHERE id = ?').run(nextActive, id);
  res.json({ ok: true });
});

router.delete('/students/:id', requireStaffAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID peserta tidak valid.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, nisn, username FROM students WHERE id = ?').get(id) as
    | { id: number; nisn: string; username: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    return;
  }
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'STUDENT_DELETED',
    resourceType: 'student',
    resourceId: id,
    details: { nisn: existing.nisn, username: existing.username },
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

router.post('/students/bulk', ...staffGuard, bulkRateLimiter, (req, res) => {
  const items = req.body?.students;
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Payload harus berisi array students minimal 1 baris.' });
    return;
  }
  if (items.length > INPUT_LIMITS.BULK_MAX_ITEMS) {
    res.status(400).json({ error: `Maksimal ${INPUT_LIMITS.BULK_MAX_ITEMS} peserta per batch.` });
    return;
  }

  const db = getDb();
  const errors: Array<{ row: number; reason: string }> = [];
  let inserted = 0;

  const insertStmt = db.prepare(
    `INSERT INTO students (nisn, username, full_name, class_name, password_hash, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`
  );

  const tx = db.transaction(() => {
    for (let i = 0; i < items.length; i++) {
      const raw = items[i] as Record<string, unknown>;
      const nisn = sanitizePlainText(String(raw.nisn ?? ''), INPUT_LIMITS.NISN_MAX);
      const usernameCheck = validateUsername(raw.username ?? nisn);
      const nameCheck = validateFullName(raw.full_name);
      const className = sanitizePlainText(String(raw.class_name ?? ''), INPUT_LIMITS.CLASS_NAME_MAX);
      const passwordRaw = typeof raw.password === 'string' && raw.password.length >= 8 ? raw.password : nisn;
      const passwordCheck = validatePassword(passwordRaw);

      if (nisn.length < 4 || !/^[a-zA-Z0-9-]+$/.test(nisn)) {
        errors.push({ row: i + 1, reason: 'NISN tidak valid (minimal 4 karakter alfanumerik).' });
        continue;
      }
      if (!usernameCheck.ok) {
        errors.push({ row: i + 1, reason: usernameCheck.error });
        continue;
      }
      if (!nameCheck.ok) {
        errors.push({ row: i + 1, reason: nameCheck.error });
        continue;
      }
      if (!className) {
        errors.push({ row: i + 1, reason: 'Kelas wajib diisi.' });
        continue;
      }
      if (!passwordCheck.ok) {
        errors.push({ row: i + 1, reason: passwordCheck.error });
        continue;
      }

      try {
        insertStmt.run(
          nisn,
          usernameCheck.value,
          nameCheck.value,
          className,
          hashPassword(passwordCheck.value)
        );
        inserted += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        errors.push({
          row: i + 1,
          reason: msg.includes('UNIQUE')
            ? `NISN (${nisn}) atau username (${usernameCheck.value}) sudah terdaftar.`
            : 'Gagal menyimpan baris peserta.',
        });
      }
    }
  });
  tx();

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'STUDENTS_BULK_IMPORTED',
    resourceType: 'student',
    details: { inserted, skipped: errors.length },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    inserted,
    skipped: errors.length,
    errors,
  });
});

export default router;
