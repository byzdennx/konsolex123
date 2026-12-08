import { Router } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import { requireRole, requireStaffAuth, requireStudentAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getClientIp, sanitizePlainText } from '../security/validation.ts';

const router = Router();

const submitRateLimiter = createRateLimiter({
  name: 'exam-submit',
  windowMs: 60 * 1000,
  maxRequests: 15,
});

const heartbeatRateLimiter = createRateLimiter({
  name: 'exam-heartbeat',
  windowMs: 60 * 1000,
  maxRequests: 40,
});

interface QuestionRow {
  id: number;
  question_type: 'multiple_choice' | 'complex_multiple_choice' | 'true_false';
  prompt: string;
  options_json: string;
  correct_answer_json: string;
  points: number;
  order_index: number;
}

function gradeExamAnswers(
  questions: QuestionRow[],
  answersMap: Record<string, string[]>
): {
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
} {
  let earnedPoints = 0;
  let maxScore = 0;
  let correctCount = 0;

  for (const q of questions) {
    maxScore += q.points;
    const expected = (JSON.parse(q.correct_answer_json) as string[]).slice().sort();
    const submittedRaw = answersMap[String(q.id)];
    const submitted = Array.isArray(submittedRaw)
      ? Array.from(new Set(submittedRaw.map((x) => String(x)))).sort()
      : [];

    if (
      expected.length === submitted.length &&
      expected.every((val, idx) => val === submitted[idx])
    ) {
      earnedPoints += q.points;
      correctCount += 1;
    }
  }

  const normalizedScore = maxScore > 0 ? Math.round((earnedPoints / maxScore) * 10000) / 100 : 0;
  return {
    score: normalizedScore,
    maxScore,
    correctCount,
    totalQuestions: questions.length,
  };
}

function sanitizeAnswersPayload(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string[]> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 300);
  for (const [key, val] of entries) {
    if (!/^\d{1,10}$/.test(key)) continue;
    if (Array.isArray(val)) {
      result[key] = val.slice(0, 10).map((v) => sanitizePlainText(String(v), 20));
    } else if (typeof val === 'string') {
      result[key] = [sanitizePlainText(val, 20)];
    }
  }
  return result;
}

interface RoomJoinRow {
  id: number;
  subject_id: number | null;
  title: string;
  room_token: string;
  duration_minutes: number;
  show_result: number;
  shuffle_questions: number;
  max_violations: number;
  status: string;
  is_simulation: number;
  simulation_question_type: 'multiple_choice' | 'complex_multiple_choice' | 'true_false' | null;
  subject_name: string;
  subject_code: string;
}

function getQuestionsForRoom(
  db: ReturnType<typeof getDb>,
  room: { id: number; is_simulation: number; simulation_question_type: string | null }
): QuestionRow[] {
  if (room.is_simulation === 1 && room.simulation_question_type) {
    return db
      .prepare(
        `SELECT id, question_type, prompt, options_json, correct_answer_json, points, order_index
         FROM questions
         WHERE question_type = ?
         ORDER BY subject_id ASC, order_index ASC, id ASC`
      )
      .all(room.simulation_question_type) as QuestionRow[];
  }
  return db
    .prepare(
      `SELECT id, question_type, prompt, options_json, correct_answer_json, points, order_index
       FROM questions
       WHERE exam_room_id = ?
       ORDER BY order_index ASC, id ASC`
    )
    .all(room.id) as QuestionRow[];
}

// ============================================================================
// STUDENT EXAM CLIENT ENDPOINTS (ANDROID RETROFIT / OKHTTP)
// ============================================================================

router.get('/exam/simulations', requireStudentAuth, (_req, res) => {
  const db = getDb();
  const simulations = db
    .prepare(
      `SELECT r.id, r.title, r.duration_minutes, r.show_result, r.shuffle_questions,
        r.max_violations, r.status, r.simulation_question_type,
        (SELECT COUNT(*) FROM questions q WHERE q.question_type = r.simulation_question_type) AS question_count
       FROM exam_rooms r
       WHERE r.is_simulation = 1
       ORDER BY r.id ASC`
    )
    .all() as Array<{
    id: number;
    title: string;
    duration_minutes: number;
    show_result: number;
    shuffle_questions: number;
    max_violations: number;
    status: string;
    simulation_question_type: string;
    question_count: number;
  }>;

  res.json({
    simulations: simulations.map((sim) => ({
      ...sim,
      requires_token: false,
      show_result: Boolean(sim.show_result),
      shuffle_questions: Boolean(sim.shuffle_questions),
    })),
  });
});

router.post('/exam/join', requireStudentAuth, (req, res) => {
  const rawToken = typeof req.body?.room_token === 'string' ? req.body.room_token : '';
  const token = sanitizePlainText(rawToken, 12).toUpperCase();
  const requestedRoomId = Number(req.body?.simulation_id ?? req.body?.exam_room_id ?? 0);
  const requestedSimType = sanitizePlainText(req.body?.simulation_type, 32);
  const resetSimulation = req.body?.reset_simulation === true;
  const deviceInfo = sanitizePlainText(req.body?.device_info, 120) || 'Android Client';
  const ip = getClientIp(req);

  const db = getDb();
  let room: RoomJoinRow | undefined;

  if (token.length > 0) {
    if (!/^[A-Z0-9]{4,10}$/.test(token)) {
      res.status(400).json({ error: 'Format token ruangan tidak valid.' });
      return;
    }
    room = db
      .prepare(
        `SELECT r.*,
          COALESCE(s.name, 'Semua Mata Pelajaran') AS subject_name,
          COALESCE(s.code, 'SIMULASI') AS subject_code
         FROM exam_rooms r
         LEFT JOIN subjects s ON s.id = r.subject_id
         WHERE r.room_token = ?`
      )
      .get(token) as RoomJoinRow | undefined;
  } else if (Number.isInteger(requestedRoomId) && requestedRoomId > 0) {
    room = db
      .prepare(
        `SELECT r.*,
          COALESCE(s.name, 'Semua Mata Pelajaran') AS subject_name,
          COALESCE(s.code, 'SIMULASI') AS subject_code
         FROM exam_rooms r
         LEFT JOIN subjects s ON s.id = r.subject_id
         WHERE r.id = ? AND r.is_simulation = 1`
      )
      .get(requestedRoomId) as RoomJoinRow | undefined;
  } else if (
    requestedSimType === 'multiple_choice' ||
    requestedSimType === 'complex_multiple_choice' ||
    requestedSimType === 'true_false'
  ) {
    room = db
      .prepare(
        `SELECT r.*,
          COALESCE(s.name, 'Semua Mata Pelajaran') AS subject_name,
          COALESCE(s.code, 'SIMULASI') AS subject_code
         FROM exam_rooms r
         LEFT JOIN subjects s ON s.id = r.subject_id
         WHERE r.is_simulation = 1 AND r.simulation_question_type = ?`
      )
      .get(requestedSimType) as RoomJoinRow | undefined;
  } else {
    res.status(400).json({
      error: 'Masukkan token ruang ujian atau pilih ruang simulasi.',
    });
    return;
  }

  if (!room) {
    res.status(404).json({ error: 'Ruang ujian tidak ditemukan.' });
    return;
  }
  if (room.status !== 'active') {
    res.status(403).json({
      error:
        room.status === 'draft'
          ? 'Ruang ujian belum dibuka oleh pengawas.'
          : 'Sesi ruang ujian ini sudah ditutup.',
    });
    return;
  }

  const questions = getQuestionsForRoom(db, room);

  const studentId = req.studentUser!.id;
  let session = db
    .prepare('SELECT * FROM exam_sessions WHERE exam_room_id = ? AND student_id = ?')
    .get(room.id, studentId) as
    | {
        id: number;
        status: string;
        remaining_seconds: number;
        violation_count: number;
        answers_json: string;
      }
    | undefined;

  if (session && (session.status === 'submitted' || session.status === 'force_submitted')) {
    if (room.is_simulation === 1 && resetSimulation) {
      db.prepare('DELETE FROM exam_sessions WHERE id = ?').run(session.id);
      session = undefined;
    } else {
      res.status(409).json({ error: 'Anda sudah menyelesaikan ujian di ruangan ini.' });
      return;
    }
  }

  if (!session) {
    const initialSeconds = room.duration_minutes * 60;
    const info = db
      .prepare(
        `INSERT INTO exam_sessions (
          exam_room_id, student_id, status, remaining_seconds, last_heartbeat_at,
          device_info, ip_address, total_questions
        ) VALUES (?, ?, 'in_progress', ?, datetime('now'), ?, ?, ?)`
      )
      .run(room.id, studentId, initialSeconds, deviceInfo, ip, questions.length);

    session = db
      .prepare('SELECT * FROM exam_sessions WHERE id = ?')
      .get(info.lastInsertRowid) as typeof session;

    logAuditEvent({
      actorType: 'student',
      actorId: studentId,
      actorUsername: req.studentUser!.username,
      action: room.is_simulation === 1 ? 'SIMULATION_SESSION_STARTED' : 'EXAM_SESSION_STARTED',
      resourceType: 'exam_room',
      resourceId: room.id,
      details: {
        room_token: room.is_simulation === 1 ? null : room.room_token,
        is_simulation: Boolean(room.is_simulation),
        device_info: deviceInfo,
      },
      ipAddress: ip,
    });
  } else {
    db.prepare(
      `UPDATE exam_sessions
       SET last_heartbeat_at = datetime('now'), device_info = ?, ip_address = ?
       WHERE id = ?`
    ).run(deviceInfo, ip, session.id);
  }

  const sanitizedQuestions = questions.map((q) => ({
    id: q.id,
    question_type: q.question_type,
    prompt: q.prompt,
    options: JSON.parse(q.options_json),
    points: q.points,
    order_index: q.order_index,
  }));

  res.json({
    session: {
      id: session!.id,
      status: session!.status,
      remaining_seconds: session!.remaining_seconds,
      violation_count: session!.violation_count,
      saved_answers: JSON.parse(session!.answers_json || '{}'),
    },
    exam_room: {
      id: room.id,
      title: room.title,
      room_token: room.is_simulation === 1 ? null : room.room_token,
      is_simulation: Boolean(room.is_simulation),
      simulation_question_type: room.simulation_question_type,
      requires_token: room.is_simulation !== 1,
      subject_code: room.subject_code,
      subject_name: room.subject_name,
      duration_minutes: room.duration_minutes,
      show_result: Boolean(room.show_result),
      shuffle_questions: Boolean(room.shuffle_questions),
      max_violations: room.max_violations,
      keyboard_locked: true,
    },
    questions: sanitizedQuestions,
  });
});

router.post('/exam/heartbeat', requireStudentAuth, heartbeatRateLimiter, (req, res) => {
  const examRoomId = Number(req.body?.exam_room_id);
  const remainingSecondsRaw = Number(req.body?.remaining_seconds);
  const violationEvent = sanitizePlainText(req.body?.violation_event, 60);
  const deviceInfo = sanitizePlainText(req.body?.device_info, 120);
  const answers = req.body?.answers !== undefined ? sanitizeAnswersPayload(req.body.answers) : null;

  if (!Number.isInteger(examRoomId) || examRoomId <= 0) {
    res.status(400).json({ error: 'exam_room_id wajib valid.' });
    return;
  }

  const db = getDb();
  const session = db
    .prepare(
      `SELECT es.*, er.max_violations, er.show_result, er.is_simulation, er.simulation_question_type
       FROM exam_sessions es
       JOIN exam_rooms er ON er.id = es.exam_room_id
       WHERE es.exam_room_id = ? AND es.student_id = ?`
    )
    .get(examRoomId, req.studentUser!.id) as
    | {
        id: number;
        status: string;
        remaining_seconds: number;
        violation_count: number;
        last_violation_reason: string | null;
        answers_json: string;
        max_violations: number;
        show_result: number;
        is_simulation: number;
        simulation_question_type: string | null;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
    return;
  }

  if (session.status === 'submitted' || session.status === 'force_submitted') {
    res.json({
      status: session.status,
      force_submitted: session.status === 'force_submitted',
      remaining_seconds: 0,
    });
    return;
  }

  const nextRemaining =
    Number.isFinite(remainingSecondsRaw) && remainingSecondsRaw >= 0
      ? Math.min(session.remaining_seconds, Math.floor(remainingSecondsRaw))
      : session.remaining_seconds;

  let nextViolations = session.violation_count;
  let nextReason = session.last_violation_reason;

  if (violationEvent.length > 0) {
    nextViolations += 1;
    nextReason = violationEvent;
    logAuditEvent({
      actorType: 'student',
      actorId: req.studentUser!.id,
      actorUsername: req.studentUser!.username,
      action: 'EXAM_VIOLATION_DETECTED',
      resourceType: 'exam_session',
      resourceId: session.id,
      details: { event: violationEvent, violation_count: nextViolations },
      ipAddress: getClientIp(req),
    });
  }

  const nextAnswersJson = answers ? JSON.stringify(answers) : session.answers_json;

  // Auto-force-submit if violations reach limit
  if (nextViolations >= session.max_violations) {
    const questions = getQuestionsForRoom(db, {
      id: examRoomId,
      is_simulation: session.is_simulation,
      simulation_question_type: session.simulation_question_type,
    });
    const graded = gradeExamAnswers(questions, JSON.parse(nextAnswersJson || '{}'));

    db.prepare(
      `UPDATE exam_sessions
       SET status = 'force_submitted',
           submitted_at = datetime('now'),
           remaining_seconds = 0,
           last_heartbeat_at = datetime('now'),
           violation_count = ?,
           last_violation_reason = ?,
           device_info = COALESCE(NULLIF(?, ''), device_info),
           answers_json = ?,
           score = ?, max_score = ?, correct_count = ?, total_questions = ?
       WHERE id = ?`
    ).run(
      nextViolations,
      nextReason,
      deviceInfo,
      nextAnswersJson,
      graded.score,
      graded.maxScore,
      graded.correctCount,
      graded.totalQuestions,
      session.id
    );

    res.json({
      status: 'force_submitted',
      force_submitted: true,
      violation_count: nextViolations,
      max_violations: session.max_violations,
      remaining_seconds: 0,
    });
    return;
  }

  db.prepare(
    `UPDATE exam_sessions
     SET status = 'in_progress',
         remaining_seconds = ?,
         last_heartbeat_at = datetime('now'),
         violation_count = ?,
         last_violation_reason = ?,
         device_info = COALESCE(NULLIF(?, ''), device_info),
         answers_json = ?
     WHERE id = ?`
  ).run(
    nextRemaining,
    nextViolations,
    nextReason,
    deviceInfo,
    nextAnswersJson,
    session.id
  );

  res.json({
    status: 'in_progress',
    force_submitted: false,
    remaining_seconds: nextRemaining,
    violation_count: nextViolations,
    max_violations: session.max_violations,
  });
});

router.post('/exam/submit', requireStudentAuth, submitRateLimiter, (req, res) => {
  const examRoomId = Number(req.body?.exam_room_id);
  const remainingSecondsRaw = Number(req.body?.remaining_seconds ?? 0);
  const autoSubmitted = remainingSecondsRaw <= 0 || req.body?.auto_submitted === true;

  if (!Number.isInteger(examRoomId) || examRoomId <= 0) {
    res.status(400).json({ error: 'exam_room_id wajib valid.' });
    return;
  }

  const db = getDb();
  const room = db
    .prepare('SELECT id, title, show_result, is_simulation, simulation_question_type FROM exam_rooms WHERE id = ?')
    .get(examRoomId) as
    | {
        id: number;
        title: string;
        show_result: number;
        is_simulation: number;
        simulation_question_type: string | null;
      }
    | undefined;

  if (!room) {
    res.status(404).json({ error: 'Ruang ujian tidak ditemukan.' });
    return;
  }

  const session = db
    .prepare('SELECT * FROM exam_sessions WHERE exam_room_id = ? AND student_id = ?')
    .get(examRoomId, req.studentUser!.id) as
    | {
        id: number;
        status: string;
        answers_json: string;
        score: number | null;
        max_score: number | null;
        correct_count: number | null;
        total_questions: number | null;
      }
    | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sesi ujian belum dimulai.' });
    return;
  }

  if (session.status === 'submitted' || session.status === 'force_submitted') {
    res.json({
      submitted: true,
      already_submitted: true,
      show_result: Boolean(room.show_result),
      ...(room.show_result === 1
        ? {
            score: session.score,
            max_score: session.max_score,
            correct_count: session.correct_count,
            total_questions: session.total_questions,
          }
        : {
            score_hidden: true,
            message: 'Jawaban sudah tersimpan. Nilai disembunyikan sesuai pengaturan ruang ujian.',
          }),
    });
    return;
  }

  const submittedAnswers =
    req.body?.answers !== undefined
      ? sanitizeAnswersPayload(req.body.answers)
      : (JSON.parse(session.answers_json || '{}') as Record<string, string[]>);

  const questions = getQuestionsForRoom(db, room);

  const graded = gradeExamAnswers(questions, submittedAnswers);

  db.prepare(
    `UPDATE exam_sessions
     SET status = 'submitted',
         submitted_at = datetime('now'),
         remaining_seconds = ?,
         last_heartbeat_at = datetime('now'),
         answers_json = ?,
         score = ?,
         max_score = ?,
         correct_count = ?,
         total_questions = ?
     WHERE id = ?`
  ).run(
    Math.max(0, Math.floor(remainingSecondsRaw)),
    JSON.stringify(submittedAnswers),
    graded.score,
    graded.maxScore,
    graded.correctCount,
    graded.totalQuestions,
    session.id
  );

  logAuditEvent({
    actorType: 'student',
    actorId: req.studentUser!.id,
    actorUsername: req.studentUser!.username,
    action: autoSubmitted ? 'EXAM_AUTO_SUBMITTED_TIMER_ZERO' : 'EXAM_SUBMITTED',
    resourceType: 'exam_session',
    resourceId: session.id,
    details: { exam_room_id: examRoomId, auto_submitted: autoSubmitted },
    ipAddress: getClientIp(req),
  });

  if (room.show_result === 0) {
    res.json({
      submitted: true,
      auto_submitted: autoSubmitted,
      show_result: false,
      score_hidden: true,
      message: 'Ujian selesai dan jawaban berhasil disimpan. Nilai disembunyikan oleh sekolah.',
    });
    return;
  }

  res.json({
    submitted: true,
    auto_submitted: autoSubmitted,
    show_result: true,
    score_hidden: false,
    score: graded.score,
    max_score: graded.maxScore,
    correct_count: graded.correctCount,
    total_questions: graded.totalQuestions,
  });
});

// ============================================================================
// STAFF LIVE HEARTBEAT MONITORING
// ============================================================================

router.get('/monitoring/sessions', requireStaffAuth, requireRole('admin', 'teacher'), (req, res) => {
  const db = getDb();
  const roomId = req.query.exam_room_id ? Number(req.query.exam_room_id) : null;

  let sql = `
    SELECT es.*,
      st.nisn, st.username AS student_username, st.full_name AS student_name, st.class_name,
      er.title AS room_title, er.room_token, er.max_violations, er.show_result, er.is_simulation,
      CAST((julianday('now') - julianday(es.last_heartbeat_at)) * 86400 AS INTEGER) AS seconds_since_heartbeat
    FROM exam_sessions es
    JOIN students st ON st.id = es.student_id
    JOIN exam_rooms er ON er.id = es.exam_room_id
    WHERE 1=1
  `;
  const params: number[] = [];
  if (roomId && Number.isInteger(roomId)) {
    sql += ' AND es.exam_room_id = ?';
    params.push(roomId);
  }
  sql += ' ORDER BY es.status ASC, es.violation_count DESC, es.last_heartbeat_at DESC';

  const rows = db.prepare(sql).all(...params) as Array<{
    id: number;
    exam_room_id: number;
    student_id: number;
    status: string;
    started_at: string;
    submitted_at: string | null;
    remaining_seconds: number;
    last_heartbeat_at: string;
    violation_count: number;
    last_violation_reason: string | null;
    device_info: string | null;
    ip_address: string | null;
    score: number | null;
    nisn: string;
    student_username: string;
    student_name: string;
    class_name: string;
    room_title: string;
    room_token: string;
    max_violations: number;
    show_result: number;
    seconds_since_heartbeat: number;
  }>;

  const sessions = rows.map((row) => {
    let connectionHealth: 'online' | 'idle' | 'disconnected' | 'finished' = 'finished';
    if (row.status === 'in_progress') {
      if (row.seconds_since_heartbeat <= 35) connectionHealth = 'online';
      else if (row.seconds_since_heartbeat <= 75) connectionHealth = 'idle';
      else connectionHealth = 'disconnected';
    }
    return {
      ...row,
      connection_health: connectionHealth,
    };
  });

  res.json({ sessions });
});

router.post(
  '/monitoring/sessions/:id/force-submit',
  requireStaffAuth,
  requireRole('admin', 'teacher'),
  (req, res) => {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'ID sesi tidak valid.' });
      return;
    }

    const db = getDb();
    const session = db
      .prepare(
        `SELECT es.id, es.exam_room_id, es.status, es.answers_json,
                er.is_simulation, er.simulation_question_type
         FROM exam_sessions es
         JOIN exam_rooms er ON er.id = es.exam_room_id
         WHERE es.id = ?`
      )
      .get(sessionId) as
      | {
          id: number;
          exam_room_id: number;
          status: string;
          answers_json: string;
          is_simulation: number;
          simulation_question_type: string | null;
        }
      | undefined;

    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (session.status === 'submitted' || session.status === 'force_submitted') {
      res.status(400).json({ error: 'Sesi sudah selesai sebelumnya.' });
      return;
    }

    const questions = getQuestionsForRoom(db, {
      id: session.exam_room_id,
      is_simulation: session.is_simulation,
      simulation_question_type: session.simulation_question_type,
    });
    const graded = gradeExamAnswers(questions, JSON.parse(session.answers_json || '{}'));

    db.prepare(
      `UPDATE exam_sessions
       SET status = 'force_submitted',
           submitted_at = datetime('now'),
           remaining_seconds = 0,
           score = ?, max_score = ?, correct_count = ?, total_questions = ?
       WHERE id = ?`
    ).run(graded.score, graded.maxScore, graded.correctCount, graded.totalQuestions, sessionId);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'SESSION_FORCE_SUBMITTED',
      resourceType: 'exam_session',
      resourceId: sessionId,
      details: { exam_room_id: session.exam_room_id, score: graded.score },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, score: graded.score });
  }
);

export default router;
