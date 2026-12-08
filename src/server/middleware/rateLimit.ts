import type { NextFunction, Request, Response } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getClientIp } from '../security/validation.ts';

interface BucketRecord {
  count: number;
  resetAt: number;
  lockedUntil?: number;
}

const slidingBuckets = new Map<string, BucketRecord>();
const loginFailBuckets = new Map<string, BucketRecord>();

// Periodic cleanup to prevent unbounded memory growth
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of slidingBuckets.entries()) {
    if (entry.resetAt <= now && (!entry.lockedUntil || entry.lockedUntil <= now)) {
      slidingBuckets.delete(key);
    }
  }
  for (const [key, entry] of loginFailBuckets.entries()) {
    if (entry.resetAt <= now && (!entry.lockedUntil || entry.lockedUntil <= now)) {
      loginFailBuckets.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyGenerator?: (req: Request) => string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const customKey = options.keyGenerator ? options.keyGenerator(req) : ip;
    const key = `${options.name}:${customKey}`;
    const now = Date.now();

    let bucket = slidingBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
    }

    bucket.count += 1;
    slidingBuckets.set(key, bucket);

    const remaining = Math.max(0, options.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));

      logAuditEvent({
        actorType: 'system',
        actorUsername: 'rate-limiter',
        action: 'RATE_LIMIT_BLOCKED',
        resourceType: options.name,
        details: { key: customKey, retryAfterSec },
        ipAddress: ip,
      });

      res.status(429).json({
        error: `Terlalu banyak permintaan pada ${options.name}. Coba lagi dalam ${retryAfterSec} detik.`,
        retry_after_seconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export function checkLoginLockout(req: Request, username: string): {
  blocked: boolean;
  retryAfterSeconds?: number;
} {
  const ip = getClientIp(req);
  const key = `${ip}:${username.toLowerCase()}`;
  const now = Date.now();
  const record = loginFailBuckets.get(key);

  if (record?.lockedUntil && record.lockedUntil > now) {
    return {
      blocked: true,
      retryAfterSeconds: Math.ceil((record.lockedUntil - now) / 1000),
    };
  }
  return { blocked: false };
}

export function recordLoginFailure(req: Request, username: string): {
  locked: boolean;
  attemptsRemaining: number;
} {
  const ip = getClientIp(req);
  const key = `${ip}:${username.toLowerCase()}`;
  const now = Date.now();

  let record = loginFailBuckets.get(key);
  if (!record || record.resetAt <= now) {
    record = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
  }

  record.count += 1;
  if (record.count >= LOGIN_MAX_FAILURES) {
    record.lockedUntil = now + LOGIN_LOCKOUT_MS;
    logAuditEvent({
      actorType: 'system',
      actorUsername: username,
      action: 'LOGIN_BRUTEFORCE_LOCKED',
      resourceType: 'auth',
      details: { ip, attempts: record.count, lockoutMinutes: 15 },
      ipAddress: ip,
    });
  }

  loginFailBuckets.set(key, record);
  return {
    locked: Boolean(record.lockedUntil && record.lockedUntil > now),
    attemptsRemaining: Math.max(0, LOGIN_MAX_FAILURES - record.count),
  };
}

export function clearLoginFailures(req: Request, username: string): void {
  const ip = getClientIp(req);
  loginFailBuckets.delete(`${ip}:${username.toLowerCase()}`);
}
