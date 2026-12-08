import { getDb } from './index.ts';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_myexam_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'teacher')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS subjects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        grade_level TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS exam_rooms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        room_token TEXT NOT NULL UNIQUE,
        scheduled_start TEXT NOT NULL,
        scheduled_end TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 5 AND 360),
        show_result INTEGER NOT NULL DEFAULT 0 CHECK(show_result IN (0, 1)),
        shuffle_questions INTEGER NOT NULL DEFAULT 1 CHECK(shuffle_questions IN (0, 1)),
        max_violations INTEGER NOT NULL DEFAULT 3 CHECK(max_violations BETWEEN 1 AND 20),
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'active', 'closed')),
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        exam_room_id INTEGER REFERENCES exam_rooms(id) ON DELETE CASCADE,
        question_type TEXT NOT NULL CHECK(question_type IN ('multiple_choice', 'complex_multiple_choice', 'true_false')),
        prompt TEXT NOT NULL,
        options_json TEXT NOT NULL,
        correct_answer_json TEXT NOT NULL,
        points REAL NOT NULL DEFAULT 1.0 CHECK(points > 0),
        order_index INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nisn TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        class_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS exam_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_room_id INTEGER NOT NULL REFERENCES exam_rooms(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'submitted', 'force_submitted', 'disconnected')),
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        submitted_at TEXT,
        remaining_seconds INTEGER NOT NULL DEFAULT 0,
        last_heartbeat_at TEXT NOT NULL DEFAULT (datetime('now')),
        violation_count INTEGER NOT NULL DEFAULT 0,
        last_violation_reason TEXT,
        device_info TEXT,
        ip_address TEXT,
        answers_json TEXT NOT NULL DEFAULT '{}',
        score REAL,
        max_score REAL,
        correct_count INTEGER,
        total_questions INTEGER,
        UNIQUE(exam_room_id, student_id)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_type TEXT NOT NULL CHECK(actor_type IN ('staff', 'student', 'system')),
        actor_id INTEGER,
        actor_username TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT,
        details_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT NOT NULL DEFAULT 'unknown',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_exam_rooms_token ON exam_rooms(room_token);
      CREATE INDEX IF NOT EXISTS idx_questions_room ON questions(exam_room_id);
      CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_room ON exam_sessions(exam_room_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_student ON exam_sessions(student_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    `,
  },
  {
    version: 2,
    name: 'school_whitelist_and_access_key',
    sql: `
      CREATE TABLE IF NOT EXISTS school_settings (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        school_name TEXT NOT NULL DEFAULT '',
        domain_url TEXT NOT NULL DEFAULT '',
        access_key TEXT NOT NULL DEFAULT '',
        whitelist_submitted_at TEXT,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT OR IGNORE INTO school_settings (id, school_name, domain_url, access_key)
      VALUES (1, '', '', '');
    `,
  },
  {
    version: 3,
    name: 'exam_schedule_image_and_excel',
    sql: `
      CREATE TABLE IF NOT EXISTS exam_schedule_config (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        mode TEXT NOT NULL DEFAULT 'image' CHECK(mode IN ('image', 'excel')),
        img_source TEXT NOT NULL DEFAULT 'url' CHECK(img_source IN ('url', 'upload')),
        img_url TEXT NOT NULL DEFAULT '',
        img_blob BLOB,
        img_mime TEXT,
        jadwal_rows_json TEXT NOT NULL DEFAULT '[]',
        jadwal_text TEXT NOT NULL DEFAULT '',
        jadwal_format TEXT NOT NULL DEFAULT 'json' CHECK(jadwal_format IN ('json', 'string')),
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT OR IGNORE INTO exam_schedule_config (id, mode, img_source, img_url, jadwal_rows_json, jadwal_text, jadwal_format)
      VALUES (1, 'image', 'url', 'https://example.com/example.png', '[]', '', 'json');
    `,
  },
  {
    version: 4,
    name: 'simulation_rooms_kkm_and_clean_state',
    sql: `
      -- 1. Bersihkan seluruh data mock/demo sebelumnya agar sistem mulai bersih
      DELETE FROM exam_sessions;
      DELETE FROM questions;
      DELETE FROM exam_rooms;
      DELETE FROM subjects;
      DELETE FROM students;
      DELETE FROM audit_logs;

      UPDATE exam_schedule_config
      SET mode = 'image',
          img_source = 'url',
          img_url = '',
          img_blob = NULL,
          img_mime = NULL,
          jadwal_rows_json = '[]',
          jadwal_text = '',
          jadwal_format = 'string',
          updated_at = datetime('now')
      WHERE id = 1;

      -- 2. Rebuild exam_rooms agar subject_id nullable dan mendukung room simulasi permanen
      CREATE TABLE exam_rooms_v4 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        room_token TEXT NOT NULL UNIQUE,
        scheduled_start TEXT NOT NULL,
        scheduled_end TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 5 AND 360),
        show_result INTEGER NOT NULL DEFAULT 0 CHECK(show_result IN (0, 1)),
        shuffle_questions INTEGER NOT NULL DEFAULT 1 CHECK(shuffle_questions IN (0, 1)),
        max_violations INTEGER NOT NULL DEFAULT 3 CHECK(max_violations BETWEEN 1 AND 20),
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'active', 'closed')),
        is_simulation INTEGER NOT NULL DEFAULT 0 CHECK(is_simulation IN (0, 1)),
        simulation_question_type TEXT CHECK(simulation_question_type IN ('multiple_choice', 'complex_multiple_choice', 'true_false')),
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      DROP TABLE exam_rooms;
      ALTER TABLE exam_rooms_v4 RENAME TO exam_rooms;
      CREATE INDEX IF NOT EXISTS idx_exam_rooms_token ON exam_rooms(room_token);

      -- 3. Tambahkan kolom kkm_score di school_settings (default 75)
      ALTER TABLE school_settings ADD COLUMN kkm_score REAL NOT NULL DEFAULT 75;

      -- 4. Buat 3 ruang simulasi permanen (tidak memerlukan token & tidak bisa dihapus)
      INSERT INTO exam_rooms (
        subject_id, title, room_token, scheduled_start, scheduled_end,
        duration_minutes, show_result, shuffle_questions, max_violations,
        status, is_simulation, simulation_question_type
      ) VALUES
        (
          NULL,
          'Simulasi 1 — Semua Mapel (Pilihan Ganda)',
          'SIMPG1',
          datetime('now'),
          datetime('now', '+10 years'),
          60,
          1,
          1,
          3,
          'active',
          1,
          'multiple_choice'
        ),
        (
          NULL,
          'Simulasi 2 — Semua Mapel (Pilihan Ganda Kompleks)',
          'SIMPGK',
          datetime('now'),
          datetime('now', '+10 years'),
          60,
          1,
          1,
          3,
          'active',
          1,
          'complex_multiple_choice'
        ),
        (
          NULL,
          'Simulasi 3 — Semua Mapel (Benar / Salah)',
          'SIMBS1',
          datetime('now'),
          datetime('now', '+10 years'),
          60,
          1,
          1,
          3,
          'active',
          1,
          'true_false'
        );
    `,
  },
  {
    version: 5,
    name: 'school_access_key_permanent_lock',
    sql: `
      ALTER TABLE school_settings ADD COLUMN access_key_updated_at TEXT;

      UPDATE school_settings
      SET access_key_updated_at = COALESCE(whitelist_submitted_at, updated_at, datetime('now'))
      WHERE TRIM(access_key) != '' AND access_key_updated_at IS NULL;
    `,
  },
];

export function runMigrations(): void {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const appliedSet = new Set(appliedRows.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;

    if (migration.version === 4) {
      db.pragma('foreign_keys = OFF');
    }

    try {
      const applyTx = db.transaction(() => {
        db.exec(migration.sql);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
      });
      applyTx();
    } finally {
      if (migration.version === 4) {
        db.pragma('foreign_keys = ON');
      }
    }
  }
}
