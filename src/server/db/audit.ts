import { getDb } from './index.ts';

export interface AuditEntryInput {
  actorType: 'staff' | 'student' | 'system';
  actorId?: number | null;
  actorUsername: string;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export function logAuditEvent(entry: AuditEntryInput): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (
        actor_type, actor_id, actor_username, action, resource_type, resource_id, details_json, ip_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.actorType,
      entry.actorId ?? null,
      entry.actorUsername.slice(0, 64),
      entry.action.slice(0, 80),
      entry.resourceType.slice(0, 60),
      entry.resourceId != null ? String(entry.resourceId).slice(0, 64) : null,
      JSON.stringify(entry.details ?? {}),
      (entry.ipAddress || 'unknown').slice(0, 64)
    );
  } catch (err) {
    console.error('[AuditLog] Failed to persist audit entry:', err);
  }
}
