import { serverConfig } from '../config.ts';
import { hashPassword } from '../security/validation.ts';
import { getDb } from './index.ts';

const SIMULATION_ROOMS = [
  {
    title: 'Simulasi 1 — Semua Mapel (Pilihan Ganda)',
    room_token: 'SIMPG1',
    simulation_question_type: 'multiple_choice',
  },
  {
    title: 'Simulasi 2 — Semua Mapel (Pilihan Ganda Kompleks)',
    room_token: 'SIMPGK',
    simulation_question_type: 'complex_multiple_choice',
  },
  {
    title: 'Simulasi 3 — Semua Mapel (Benar / Salah)',
    room_token: 'SIMBS1',
    simulation_question_type: 'true_false',
  },
] as const;

export function runSeeders(): void {
  const db = getDb();

  // 1. Jika DEFAULT_ADMIN_PASSWORD disetel secara eksplisit melalui .env, sinkronkan akun admin tersebut.
  // Jika tidak disetel, biarkan tabel users kosong agar Setup Admin Pertama muncul di dashboard.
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
    }
  }

  // 2. Pastikan 3 ruang ujian simulasi permanen selalu tersedia tanpa mock data lainnya.
  const insertSim = db.prepare(
    `INSERT INTO exam_rooms (
      subject_id, title, room_token, scheduled_start, scheduled_end,
      duration_minutes, show_result, shuffle_questions, max_violations,
      status, is_simulation, simulation_question_type
    ) VALUES (
      NULL, ?, ?, datetime('now'), datetime('now', '+10 years'),
      60, 1, 1, 3, 'active', 1, ?
    )`
  );

  for (const sim of SIMULATION_ROOMS) {
    const exists = db
      .prepare('SELECT id FROM exam_rooms WHERE is_simulation = 1 AND simulation_question_type = ?')
      .get(sim.simulation_question_type) as { id: number } | undefined;
    if (!exists) {
      insertSim.run(sim.title, sim.room_token, sim.simulation_question_type);
    }
  }

  // 3. Jika variabel lingkungan SCHOOL_ACCESS_KEY disetel dan database belum memiliki
  // Kode Akses (misal setelah container baru / update / redeploy), pulihkan otomatis.
  if (serverConfig.schoolAccessKey.length >= 4) {
    const currentSettings = db
      .prepare('SELECT school_name, domain_url, access_key, whitelist_submitted_at, access_key_updated_at FROM school_settings WHERE id = 1')
      .get() as
      | {
          school_name: string;
          domain_url: string;
          access_key: string;
          whitelist_submitted_at: string | null;
          access_key_updated_at: string | null;
        }
      | undefined;

    if (currentSettings && !currentSettings.access_key) {
      const nextSchoolName = currentSettings.school_name || serverConfig.schoolName;
      const nextDomainUrl = currentSettings.domain_url || serverConfig.schoolDomainUrl;
      db.prepare(
        `UPDATE school_settings
         SET school_name = ?,
             domain_url = ?,
             access_key = ?,
             whitelist_submitted_at = COALESCE(whitelist_submitted_at, datetime('now')),
             access_key_updated_at = COALESCE(access_key_updated_at, datetime('now')),
             updated_at = datetime('now')
         WHERE id = 1`
      ).run(nextSchoolName, nextDomainUrl, serverConfig.schoolAccessKey);
    }
  }
}
