import { Router } from 'express';
import { logAuditEvent } from '../db/audit.ts';
import { getDb } from '../db/index.ts';
import { requireRole, requireStaffAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getClientIp, sanitizePlainText } from '../security/validation.ts';

const router = Router();
const staffGuard = [requireStaffAuth, requireRole('admin', 'teacher')];

const jadwalRateLimiter = createRateLimiter({
  name: 'jadwal-public',
  windowMs: 60 * 1000,
  maxRequests: 120,
});

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

interface ScheduleConfigRow {
  id: number;
  mode: 'image' | 'excel';
  img_source: 'url' | 'upload';
  img_url: string;
  img_blob: Buffer | null;
  img_mime: string | null;
  jadwal_rows_json: string;
  jadwal_text: string;
  jadwal_format: 'json' | 'string';
  updated_at: string;
}

function validateHttpUrl(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'URL wajib berupa teks.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 500) {
    return { ok: false, error: 'Panjang URL harus 8–500 karakter.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'URL hanya boleh menggunakan protokol http:// atau https://.' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Format URL tidak valid.' };
  }
}

function buildPublicOrigin(req: {
  headers: Record<string, string | string[] | undefined>;
  protocol?: string;
}): string {
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || 'localhost:3000';
  const proto = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol || 'http';
  return `${proto}://${host}`;
}

/**
 * Public endpoint for Android / web clients:
 * - If mode === 'image' -> { "img": "https://..." }
 * - If mode === 'excel' -> { "jadwal": [...] } or { "jadwal": "..." }
 */
router.get('/jadwal', jadwalRateLimiter, (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM exam_schedule_config WHERE id = 1')
    .get() as ScheduleConfigRow | undefined;

  if (!row) {
    res.json({ img: '' });
    return;
  }

  if (row.mode === 'image') {
    if (row.img_source === 'upload' && row.img_blob) {
      const origin = buildPublicOrigin(req);
      const version = encodeURIComponent(row.updated_at);
      res.json({ img: `${origin}/api/jadwal/image?v=${version}` });
      return;
    }
    res.json({ img: row.img_url });
    return;
  }

  // Excel mode
  if (row.jadwal_format === 'string') {
    res.json({ jadwal: row.jadwal_text });
    return;
  }

  try {
    const parsedRows = JSON.parse(row.jadwal_rows_json || '[]');
    res.json({ jadwal: parsedRows });
  } catch {
    res.json({ jadwal: [] });
  }
});

/**
 * Explicit Excel schedule endpoint:
 * Always returns { "jadwal": "..." } or { "jadwal": [...] } from saved Excel config
 */
router.get('/jadwal/excel', jadwalRateLimiter, (_req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT jadwal_rows_json, jadwal_text, jadwal_format FROM exam_schedule_config WHERE id = 1')
    .get() as Pick<ScheduleConfigRow, 'jadwal_rows_json' | 'jadwal_text' | 'jadwal_format'> | undefined;

  if (!row) {
    res.json({ jadwal: '' });
    return;
  }

  if (row.jadwal_format === 'string') {
    res.json({ jadwal: row.jadwal_text || '' });
    return;
  }

  try {
    const parsedRows = JSON.parse(row.jadwal_rows_json || '[]');
    res.json({ jadwal: parsedRows });
  } catch {
    res.json({ jadwal: [] });
  }
});

/**
 * Serves uploaded schedule image safely when img_source === 'upload'
 */
router.get('/jadwal/image', jadwalRateLimiter, (_req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT img_blob, img_mime FROM exam_schedule_config WHERE id = 1')
    .get() as { img_blob: Buffer | null; img_mime: string | null } | undefined;

  if (!row || !row.img_blob || !row.img_mime || !ALLOWED_IMAGE_MIMES.has(row.img_mime)) {
    res.status(404).json({ error: 'Gambar jadwal tidak ditemukan.' });
    return;
  }

  res.setHeader('Content-Type', row.img_mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.send(row.img_blob);
});

/**
 * Staff configuration endpoints
 */
router.get('/jadwal/config', ...staffGuard, (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM exam_schedule_config WHERE id = 1')
    .get() as ScheduleConfigRow | undefined;

  if (!row) {
    res.json({
      config: {
        mode: 'image',
        img_source: 'url',
        img_url: '',
        has_uploaded_image: false,
        uploaded_image_url: '',
        jadwal_rows: [],
        jadwal_text: '',
        jadwal_format: 'string',
        updated_at: '',
      },
    });
    return;
  }

  const origin = buildPublicOrigin(req);
  res.json({
    config: {
      mode: row.mode,
      img_source: row.img_source,
      img_url: row.img_url,
      has_uploaded_image: Boolean(row.img_blob),
      uploaded_image_url: row.img_blob
        ? `${origin}/api/jadwal/image?v=${encodeURIComponent(row.updated_at)}`
        : '',
      jadwal_rows: JSON.parse(row.jadwal_rows_json || '[]'),
      jadwal_text: row.jadwal_text,
      jadwal_format: row.jadwal_format,
      updated_at: row.updated_at,
    },
  });
});

router.put('/jadwal/config', ...staffGuard, (req, res) => {
  const mode = req.body?.mode === 'excel' ? 'excel' : req.body?.mode === 'image' ? 'image' : null;
  if (!mode) {
    res.status(400).json({ error: "Mode jadwal harus 'image' atau 'excel'." });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM exam_schedule_config WHERE id = 1')
    .get() as ScheduleConfigRow | undefined;

  if (mode === 'image') {
    const imgSource = req.body?.img_source === 'upload' ? 'upload' : 'url';
    let nextImgUrl = existing?.img_url ?? '';
    let nextBlob: Buffer | null = existing?.img_blob ?? null;
    let nextMime: string | null = existing?.img_mime ?? null;

    if (imgSource === 'url') {
      const urlCheck = validateHttpUrl(req.body?.img_url);
      if (!urlCheck.ok) {
        res.status(400).json({ error: urlCheck.error });
        return;
      }
      nextImgUrl = urlCheck.value;
    } else {
      // Upload mode
      if (typeof req.body?.img_data_url === 'string' && req.body.img_data_url.length > 0) {
        const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
          req.body.img_data_url.trim()
        );
        if (!match) {
          res.status(400).json({
            error: 'Format gambar tidak valid. Gunakan PNG, JPG/JPEG, atau WEBP.',
          });
          return;
        }
        const mime = match[1];
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
          res.status(400).json({ error: 'Tipe MIME gambar tidak diizinkan.' });
          return;
        }
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
          res.status(400).json({ error: 'Ukuran gambar maksimal 2 MB.' });
          return;
        }
        nextBlob = buffer;
        nextMime = mime;
      } else if (!nextBlob) {
        res.status(400).json({ error: 'Silakan pilih file gambar jadwal terlebih dahulu.' });
        return;
      }
    }

    db.prepare(
      `UPDATE exam_schedule_config
       SET mode = 'image',
           img_source = ?,
           img_url = ?,
           img_blob = ?,
           img_mime = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    ).run(imgSource, nextImgUrl, nextBlob, nextMime, req.staffUser!.id);

    logAuditEvent({
      actorType: 'staff',
      actorId: req.staffUser!.id,
      actorUsername: req.staffUser!.username,
      action: 'SCHEDULE_UPDATED',
      resourceType: 'exam_schedule',
      resourceId: 1,
      details: { mode: 'image', img_source: imgSource },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, mode: 'image' });
    return;
  }

  // mode === 'excel'
  const jadwalFormat = req.body?.jadwal_format === 'json' ? 'json' : 'string';
  let nextRowsJson = existing?.jadwal_rows_json ?? '[]';
  let nextText = existing?.jadwal_text ?? '';
  let parsedSanitizedRows: Array<Record<string, string>> | null = null;

  if (Array.isArray(req.body?.jadwal_rows) && req.body.jadwal_rows.length > 0) {
    const rawRows = req.body.jadwal_rows as unknown[];
    if (rawRows.length > 500) {
      res.status(400).json({ error: 'Maksimal 500 baris jadwal per file.' });
      return;
    }
    parsedSanitizedRows = rawRows.map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return {};
      const cleanRow: Record<string, string> = {};
      for (const [k, v] of Object.entries(row as Record<string, unknown>).slice(0, 20)) {
        const cleanKey = sanitizePlainText(k, 60);
        if (!cleanKey) continue;
        cleanRow[cleanKey] = sanitizePlainText(v == null ? '' : String(v), 300);
      }
      return cleanRow;
    });
    nextRowsJson = JSON.stringify(parsedSanitizedRows);
  }

  if (jadwalFormat === 'json') {
    const existingRows = JSON.parse(nextRowsJson || '[]') as unknown[];
    if (!Array.isArray(existingRows) || existingRows.length === 0) {
      res.status(400).json({
        error: 'Data jadwal Excel kosong. Unggah file Excel (.xlsx/.csv) dengan minimal 1 baris jadwal.',
      });
      return;
    }
    if (typeof req.body?.jadwal_text === 'string' && req.body.jadwal_text.trim().length > 0) {
      nextText = sanitizePlainText(req.body.jadwal_text, 20000);
    } else if (parsedSanitizedRows) {
      nextText = parsedSanitizedRows
        .map((r) => Object.values(r).filter(Boolean).join(' | '))
        .join('\n');
    }
  } else {
    const rawText = typeof req.body?.jadwal_text === 'string' ? req.body.jadwal_text.trim() : '';
    if (rawText.length >= 3) {
      if (rawText.startsWith('http://') || rawText.startsWith('https://')) {
        const urlCheck = validateHttpUrl(rawText);
        if (!urlCheck.ok) {
          res.status(400).json({ error: urlCheck.error });
          return;
        }
        nextText = urlCheck.value;
      } else {
        nextText = sanitizePlainText(rawText, 20000);
      }
    } else if (parsedSanitizedRows && parsedSanitizedRows.length > 0) {
      nextText = parsedSanitizedRows
        .map((r) => Object.values(r).filter(Boolean).join(' | '))
        .join('\n');
    } else {
      res.status(400).json({
        error: 'Unggah file Excel atau isi teks / URL jadwal minimal 3 karakter.',
      });
      return;
    }
  }

  db.prepare(
    `UPDATE exam_schedule_config
     SET mode = 'excel',
         jadwal_rows_json = ?,
         jadwal_text = ?,
         jadwal_format = ?,
         updated_by = ?,
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(nextRowsJson, nextText, jadwalFormat, req.staffUser!.id);

  logAuditEvent({
    actorType: 'staff',
    actorId: req.staffUser!.id,
    actorUsername: req.staffUser!.username,
    action: 'SCHEDULE_UPDATED',
    resourceType: 'exam_schedule',
    resourceId: 1,
    details: { mode: 'excel', jadwal_format: jadwalFormat },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, mode: 'excel' });
});

export default router;
