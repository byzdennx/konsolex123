import crypto from 'node:crypto';
import path from 'node:path';

// Generate an ephemeral in-memory secret if JWT_SECRET is not provided in env.
// In production, always set JWT_SECRET via environment variables.
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export const serverConfig = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  databasePath: path.resolve(
    process.cwd(),
    process.env.DATABASE_PATH && process.env.DATABASE_PATH.trim() !== ''
      ? process.env.DATABASE_PATH.trim()
      : './data/myexam.db'
  ),
  jwtSecret:
    process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
      ? process.env.JWT_SECRET.trim()
      : EPHEMERAL_FALLBACK_SECRET,
  hasConfiguredJwtSecret: Boolean(
    process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
  ),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  studentJwtExpiresIn: process.env.STUDENT_JWT_EXPIRES_IN || '4h',
  defaultAdminUsername: (process.env.DEFAULT_ADMIN_USERNAME || 'admin').trim(),
  defaultAdminEmail: (process.env.DEFAULT_ADMIN_EMAIL || 'admin@sekolah.sch.id').trim(),
  defaultAdminPassword: (process.env.DEFAULT_ADMIN_PASSWORD || '').trim(),
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  cookieSecureMode: (process.env.COOKIE_SECURE || 'auto').trim().toLowerCase(),
  schoolName: (process.env.SCHOOL_NAME || '').trim().slice(0, 140),
  schoolDomainUrl: (process.env.SCHOOL_DOMAIN_URL || '').trim().slice(0, 240),
  schoolAccessKey: (process.env.SCHOOL_ACCESS_KEY || '').trim().slice(0, 64),
};
