import crypto from 'node:crypto';

export const ALLOWED_QUESTION_TYPES = [
  'multiple_choice',
  'complex_multiple_choice',
  'true_false',
] as const;

export type QuestionType = (typeof ALLOWED_QUESTION_TYPES)[number];

export const INPUT_LIMITS = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 50,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 128,
  EMAIL_MAX: 120,
  FULL_NAME_MIN: 2,
  FULL_NAME_MAX: 100,
  NISN_MAX: 30,
  CLASS_NAME_MAX: 40,
  SUBJECT_CODE_MAX: 24,
  SUBJECT_NAME_MAX: 100,
  ROOM_TITLE_MAX: 140,
  ROOM_TOKEN_LEN: 6,
  PROMPT_MAX: 4000,
  OPTION_TEXT_MAX: 1000,
  BULK_MAX_ITEMS: 500,
} as const;

/**
 * Strips control characters and neutralizes HTML tags/event handlers
 * to prevent stored XSS without corrupting math/text symbols cleanly.
 */
export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  let cleaned = value
    .replace(/\0/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  // Strip HTML tags iteratively to prevent nested tag bypasses like <scr<script>ipt>
  let previous = '';
  while (previous !== cleaned) {
    previous = cleaned;
    cleaned = cleaned.replace(/<[^>]*>/g, '');
  }

  // Neutralize javascript:/data:/vbscript: protocol prefixes in plain text
  cleaned = cleaned.replace(/(?:javascript|vbscript|data)\s*:/gi, '');

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength);
  }
  return cleaned;
}

/**
 * ReDoS-safe username validation:
 * Length check happens strictly BEFORE bounded character class evaluation.
 */
export function validateUsername(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username harus berupa teks.' };
  }
  const value = raw.trim();
  if (value.length < INPUT_LIMITS.USERNAME_MIN || value.length > INPUT_LIMITS.USERNAME_MAX) {
    return {
      ok: false,
      error: `Username harus ${INPUT_LIMITS.USERNAME_MIN}–${INPUT_LIMITS.USERNAME_MAX} karakter.`,
    };
  }
  // Linear O(n) character class check (no nested quantifiers -> ReDoS impossible)
  if (!/^[a-zA-Z0-9._-]+$/.test(value)) {
    return {
      ok: false,
      error: 'Username hanya boleh berisi huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).',
    };
  }
  return { ok: true, value: value.toLowerCase() };
}

/**
 * ReDoS-safe email validation:
 * Bounded length check + simple single-pass split rather than catastrophic backtracking regex.
 */
export function validateEmail(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Email harus berupa teks.' };
  }
  const value = raw.trim().toLowerCase();
  if (value.length < 5 || value.length > INPUT_LIMITS.EMAIL_MAX) {
    return { ok: false, error: `Email harus 5–${INPUT_LIMITS.EMAIL_MAX} karakter.` };
  }
  const atIndex = value.indexOf('@');
  const lastAtIndex = value.lastIndexOf('@');
  if (atIndex <= 0 || atIndex !== lastAtIndex || atIndex === value.length - 1) {
    return { ok: false, error: 'Format email tidak valid.' };
  }
  const localPart = value.slice(0, atIndex);
  const domainPart = value.slice(atIndex + 1);
  if (
    localPart.length > 64 ||
    domainPart.length < 3 ||
    !domainPart.includes('.') ||
    domainPart.startsWith('.') ||
    domainPart.endsWith('.')
  ) {
    return { ok: false, error: 'Format domain email tidak valid.' };
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart) || !/^[a-z0-9.-]+$/.test(domainPart)) {
    return { ok: false, error: 'Email mengandung karakter tidak diizinkan.' };
  }
  return { ok: true, value };
}

/**
 * Full name validation that accurately accepts Indonesian names with apostrophes,
 * periods, commas, hyphens, and academic titles (e.g., "Siti Aisyah, S.Pd.", "M. Rifqi Al-Faruq").
 * Avoids false-positives on legitimate names while stripping HTML/scripts.
 */
export function validateFullName(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Nama lengkap wajib diisi.' };
  }
  const cleaned = sanitizePlainText(raw, INPUT_LIMITS.FULL_NAME_MAX);
  if (cleaned.length < INPUT_LIMITS.FULL_NAME_MIN) {
    return { ok: false, error: `Nama lengkap minimal ${INPUT_LIMITS.FULL_NAME_MIN} karakter.` };
  }
  if (!/^[a-zA-Z0-9\s.,'()-]+$/.test(cleaned)) {
    return {
      ok: false,
      error: 'Nama lengkap hanya boleh berisi huruf, angka, spasi, titik, koma, tanda hubung, tanda kurung, atau apostrof.',
    };
  }
  return { ok: true, value: cleaned };
}

export function validatePassword(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password wajib diisi.' };
  }
  if (raw.length < INPUT_LIMITS.PASSWORD_MIN || raw.length > INPUT_LIMITS.PASSWORD_MAX) {
    return {
      ok: false,
      error: `Password harus ${INPUT_LIMITS.PASSWORD_MIN}–${INPUT_LIMITS.PASSWORD_MAX} karakter.`,
    };
  }
  return { ok: true, value: raw };
}

export function validateQuestionType(raw: unknown): { ok: true; value: QuestionType } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Tipe soal wajib diisi.' };
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'essay' || normalized === 'esai' || normalized === 'short_answer' || normalized === 'uraian') {
    return {
      ok: false,
      error:
        'Tipe soal Esai/Uraian dinonaktifkan demi keamanan ujian (keyboard klien dikunci selama sesi berlangsung). Gunakan Pilihan Ganda, Pilihan Ganda Kompleks, atau Benar/Salah.',
    };
  }
  if (!ALLOWED_QUESTION_TYPES.includes(normalized as QuestionType)) {
    return {
      ok: false,
      error: `Tipe soal tidak valid. Pilih salah satu: ${ALLOWED_QUESTION_TYPES.join(', ')}.`,
    };
  }
  return { ok: true, value: normalized as QuestionType };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

export function generateRoomToken(): string {
  // Unambiguous uppercase alphanumeric characters (excludes O/0, I/1/L)
  const charset = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(INPUT_LIMITS.ROOM_TOKEN_LEN);
  let token = '';
  for (let i = 0; i < INPUT_LIMITS.ROOM_TOKEN_LEN; i++) {
    token += charset[bytes[i] % charset.length];
  }
  return token;
}

export function getClientIp(req: { ip?: string; headers: Record<string, string | string[] | undefined> }): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || 'unknown').slice(0, 64);
}
