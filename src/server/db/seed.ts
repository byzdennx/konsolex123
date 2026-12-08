import { serverConfig } from '../config.ts';
import { hashPassword } from '../security/validation.ts';
import { logAuditEvent } from './audit.ts';
import { getDb } from './index.ts';

export function runSeeders(): void {
  const db = getDb();

  // 1. If DEFAULT_ADMIN_PASSWORD is explicitly configured via env, ensure that admin account exists
  // and stays synced with the configured env credential (env overrides fallback).
  if (serverConfig.defaultAdminPassword.length >= 8) {
    const existingAdmin = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(serverConfig.defaultAdminUsername.toLowerCase()) as { id: number } | undefined;

    const passwordHash = hashPassword(serverConfig.defaultAdminPassword);

    if (existingAdmin) {
      db.prepare(
        `UPDATE users
         SET email = ?, password_hash = ?, role = 'admin', is_active = 1, updated_at = datetime('now')
         WHERE id = ?`
      ).run(serverConfig.defaultAdminEmail.toLowerCase(), passwordHash, existingAdmin.id);
    } else {
      db.prepare(
        `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, 'admin', 1)`
      ).run(
        serverConfig.defaultAdminUsername.toLowerCase(),
        serverConfig.defaultAdminEmail.toLowerCase(),
        'Administrator Sekolah',
        passwordHash
      );
      logAuditEvent({
        actorType: 'system',
        actorUsername: 'system',
        action: 'ADMIN_ENV_SEEDED',
        resourceType: 'user',
        details: { username: serverConfig.defaultAdminUsername.toLowerCase() },
      });
    }
  }

  // 2. Seed initial school curriculum, exam rooms, objective questions, students & sample sessions
  const subjectCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM subjects')
    .get() as { count: number };

  if (subjectCountRow.count > 0) {
    return;
  }

  const seedTx = db.transaction(() => {
    const insertSubject = db.prepare(
      `INSERT INTO subjects (code, name, grade_level) VALUES (?, ?, ?)`
    );
    const matInfo = insertSubject.run('MAT-XII', 'Matematika Wajib', 'Kelas XII');
    const indInfo = insertSubject.run('IND-XII', 'Bahasa Indonesia', 'Kelas XII');
    const infInfo = insertSubject.run('INF-XI', 'Informatika & Logika Komputasi', 'Kelas XI');

    const now = new Date();
    const startIso = new Date(now.getTime() - 30 * 60 * 1000).toISOString();
    const endIso = new Date(now.getTime() + 90 * 60 * 1000).toISOString();
    const tomorrowStart = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const tomorrowEnd = new Date(now.getTime() + 26 * 60 * 60 * 1000).toISOString();

    const insertRoom = db.prepare(
      `INSERT INTO exam_rooms (
        subject_id, title, room_token, scheduled_start, scheduled_end,
        duration_minutes, show_result, shuffle_questions, max_violations, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Room 1: Active room with show_result = 0 (score hidden from students after submit)
    const room1 = insertRoom.run(
      matInfo.lastInsertRowid,
      'Penilaian Akhir Semester - Matematika Wajib XII',
      'MTK842',
      startIso,
      endIso,
      90,
      0,
      1,
      3,
      'active'
    );

    // Room 2: Active room with show_result = 1 (score shown immediately after submit)
    const room2 = insertRoom.run(
      infInfo.lastInsertRowid,
      'Asesmen Tengah Semester - Informatika XI',
      'INF519',
      startIso,
      endIso,
      60,
      1,
      1,
      3,
      'active'
    );

    // Room 3: Draft room scheduled for tomorrow
    insertRoom.run(
      indInfo.lastInsertRowid,
      'Try Out Literasi Bahasa Indonesia XII',
      'IND307',
      tomorrowStart,
      tomorrowEnd,
      75,
      0,
      1,
      2,
      'draft'
    );

    const insertQuestion = db.prepare(
      `INSERT INTO questions (
        subject_id, exam_room_id, question_type, prompt, options_json, correct_answer_json, points, order_index
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Questions for Room 1 (Matematika Wajib)
    const q1 = insertQuestion.run(
      matInfo.lastInsertRowid,
      room1.lastInsertRowid,
      'multiple_choice',
      'Diketahui fungsi f(x) = 3x^2 - 4x + 5. Nilai turunan pertama f\'(2) adalah...',
      JSON.stringify([
        { id: 'A', text: '6' },
        { id: 'B', text: '8' },
        { id: 'C', text: '10' },
        { id: 'D', text: '12' },
      ]),
      JSON.stringify(['B']),
      10,
      1
    );

    const q2 = insertQuestion.run(
      matInfo.lastInsertRowid,
      room1.lastInsertRowid,
      'complex_multiple_choice',
      'Pilih semua pernyataan yang BENAR mengenai matriks identitas ordo 2x2:',
      JSON.stringify([
        { id: 'A', text: 'Determinannya bernilai 1' },
        { id: 'B', text: 'Merupakan matriks diagonal' },
        { id: 'C', text: 'Semua elemennya bernilai 1' },
        { id: 'D', text: 'Inversnya adalah dirinya sendiri' },
      ]),
      JSON.stringify(['A', 'B', 'D']),
      15,
      2
    );

    const q3 = insertQuestion.run(
      matInfo.lastInsertRowid,
      room1.lastInsertRowid,
      'true_false',
      'Jika dua garis memiliki gradien yang saling berkebalikan dan berlawanan tanda (m1 * m2 = -1), maka kedua garis tersebut saling tegak lurus.',
      JSON.stringify([
        { id: 'true', text: 'Benar' },
        { id: 'false', text: 'Salah' },
      ]),
      JSON.stringify(['true']),
      10,
      3
    );

    const q4 = insertQuestion.run(
      matInfo.lastInsertRowid,
      room1.lastInsertRowid,
      'multiple_choice',
      'Dalam sebuah kotak terdapat 5 bola merah dan 3 bola biru. Peluang terambilnya 1 bola biru secara acak adalah...',
      JSON.stringify([
        { id: 'A', text: '3/5' },
        { id: 'B', text: '5/8' },
        { id: 'C', text: '3/8' },
        { id: 'D', text: '1/3' },
      ]),
      JSON.stringify(['C']),
      10,
      4
    );

    // Questions for Room 2 (Informatika)
    const q5 = insertQuestion.run(
      infInfo.lastInsertRowid,
      room2.lastInsertRowid,
      'multiple_choice',
      'Kompleksitas waktu terbaik pada algoritma Binary Search untuk array terurut berukuran n adalah...',
      JSON.stringify([
        { id: 'A', text: 'O(n)' },
        { id: 'B', text: 'O(log n)' },
        { id: 'C', text: 'O(n log n)' },
        { id: 'D', text: 'O(n^2)' },
      ]),
      JSON.stringify(['B']),
      10,
      1
    );

    const q6 = insertQuestion.run(
      infInfo.lastInsertRowid,
      room2.lastInsertRowid,
      'complex_multiple_choice',
      'Manakah protokol berikut yang beroperasi pada Application Layer model OSI / TCP-IP?',
      JSON.stringify([
        { id: 'A', text: 'HTTPS' },
        { id: 'B', text: 'DNS' },
        { id: 'C', text: 'TCP' },
        { id: 'D', text: 'SMTP' },
      ]),
      JSON.stringify(['A', 'B', 'D']),
      15,
      2
    );

    const q7 = insertQuestion.run(
      infInfo.lastInsertRowid,
      room2.lastInsertRowid,
      'true_false',
      'Parameterized query (prepared statement) efektif mencegah serangan SQL Injection karena memisahkan struktur perintah SQL dari nilai input pengguna.',
      JSON.stringify([
        { id: 'true', text: 'Benar' },
        { id: 'false', text: 'Salah' },
      ]),
      JSON.stringify(['true']),
      10,
      3
    );

    // Sample Students (password hashed with scrypt using student NISN as initial demo credential)
    const insertStudent = db.prepare(
      `INSERT INTO students (nisn, username, full_name, class_name, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    );

    const studentsSeed = [
      { nisn: '0071234501', username: 'ahmad.fauzan', fullName: 'Ahmad Fauzan', className: 'XII IPA 1' },
      { nisn: '0071234502', username: 'nadia.putri', fullName: 'Nadia Putri Lestari', className: 'XII IPA 1' },
      { nisn: '0071234503', username: 'bagas.pratama', fullName: 'Bagas Pratama', className: 'XII IPA 2' },
      { nisn: '0071234504', username: 'citra.dewanti', fullName: 'Citra Dewanti', className: 'XII IPA 2' },
      { nisn: '0081234505', username: 'dimas.saputra', fullName: 'Dimas Saputra', className: 'XI RPL 1' },
      { nisn: '0081234506', username: 'zahra.amalia', fullName: 'Zahra Amalia', className: 'XI RPL 1' },
    ];

    const studentIds: number[] = [];
    for (const st of studentsSeed) {
      const info = insertStudent.run(
        st.nisn,
        st.username,
        st.fullName,
        st.className,
        hashPassword(st.nisn)
      );
      studentIds.push(Number(info.lastInsertRowid));
    }

    // Sample active & submitted sessions for realistic monitoring and item analysis
    const insertSession = db.prepare(
      `INSERT INTO exam_sessions (
        exam_room_id, student_id, status, started_at, submitted_at, remaining_seconds,
        last_heartbeat_at, violation_count, last_violation_reason, device_info, ip_address,
        answers_json, score, max_score, correct_count, total_questions
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const recentHeartbeat = new Date(now.getTime() - 8 * 1000).toISOString();
    const staleHeartbeat = new Date(now.getTime() - 95 * 1000).toISOString();

    // Submitted student 1 in Room 1 (Matematika)
    insertSession.run(
      room1.lastInsertRowid,
      studentIds[0],
      'submitted',
      new Date(now.getTime() - 40 * 60 * 1000).toISOString(),
      new Date(now.getTime() - 5 * 60 * 1000).toISOString(),
      0,
      new Date(now.getTime() - 5 * 60 * 1000).toISOString(),
      0,
      null,
      'Android 14 · Samsung Galaxy Tab A9',
      '192.168.10.21',
      JSON.stringify({
        [String(q1.lastInsertRowid)]: ['B'],
        [String(q2.lastInsertRowid)]: ['A', 'B', 'D'],
        [String(q3.lastInsertRowid)]: ['true'],
        [String(q4.lastInsertRowid)]: ['C'],
      }),
      100,
      45,
      4,
      4
    );

    // Submitted student 2 in Room 1 (Matematika)
    insertSession.run(
      room1.lastInsertRowid,
      studentIds[1],
      'submitted',
      new Date(now.getTime() - 38 * 60 * 1000).toISOString(),
      new Date(now.getTime() - 3 * 60 * 1000).toISOString(),
      140,
      new Date(now.getTime() - 3 * 60 * 1000).toISOString(),
      1,
      'APP_FOCUS_LOST',
      'Android 13 · Xiaomi Redmi Pad',
      '192.168.10.22',
      JSON.stringify({
        [String(q1.lastInsertRowid)]: ['B'],
        [String(q2.lastInsertRowid)]: ['A', 'B'],
        [String(q3.lastInsertRowid)]: ['true'],
        [String(q4.lastInsertRowid)]: ['B'],
      }),
      44.44,
      45,
      2,
      4
    );

    // Active student 3 in Room 1 (Online heartbeat)
    insertSession.run(
      room1.lastInsertRowid,
      studentIds[2],
      'in_progress',
      new Date(now.getTime() - 25 * 60 * 1000).toISOString(),
      null,
      3900,
      recentHeartbeat,
      0,
      null,
      'Android 14 · Lenovo Tab M10',
      '192.168.10.23',
      JSON.stringify({
        [String(q1.lastInsertRowid)]: ['B'],
        [String(q3.lastInsertRowid)]: ['true'],
      }),
      null,
      45,
      null,
      4
    );

    // Disconnected / flagged student 4 in Room 1 (Stale heartbeat + 2 violations)
    insertSession.run(
      room1.lastInsertRowid,
      studentIds[3],
      'in_progress',
      new Date(now.getTime() - 28 * 60 * 1000).toISOString(),
      null,
      3720,
      staleHeartbeat,
      2,
      'SPLIT_SCREEN_ATTEMPT',
      'Android 12 · OPPO A57',
      '192.168.10.24',
      JSON.stringify({
        [String(q1.lastInsertRowid)]: ['A'],
      }),
      null,
      45,
      null,
      4
    );

    // Submitted student 5 in Room 2 (Informatika)
    insertSession.run(
      room2.lastInsertRowid,
      studentIds[4],
      'submitted',
      new Date(now.getTime() - 35 * 60 * 1000).toISOString(),
      new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
      620,
      new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
      0,
      null,
      'Android 14 · Pixel 7a',
      '192.168.10.31',
      JSON.stringify({
        [String(q5.lastInsertRowid)]: ['B'],
        [String(q6.lastInsertRowid)]: ['A', 'B', 'D'],
        [String(q7.lastInsertRowid)]: ['true'],
      }),
      100,
      35,
      3,
      3
    );

    // Active student 6 in Room 2 (Informatika)
    insertSession.run(
      room2.lastInsertRowid,
      studentIds[5],
      'in_progress',
      new Date(now.getTime() - 15 * 60 * 1000).toISOString(),
      null,
      2700,
      recentHeartbeat,
      0,
      null,
      'Android 13 · Samsung Galaxy A34',
      '192.168.10.32',
      JSON.stringify({
        [String(q5.lastInsertRowid)]: ['B'],
      }),
      null,
      35,
      null,
      3
    );

    logAuditEvent({
      actorType: 'system',
      actorUsername: 'system',
      action: 'DATABASE_SEEDED',
      resourceType: 'system',
      details: {
        subjects: 3,
        examRooms: 3,
        questions: 7,
        students: 6,
      },
    });
  });

  seedTx();
}
