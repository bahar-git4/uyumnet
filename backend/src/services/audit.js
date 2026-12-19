// Değişmez denetim izi (append-only + hash zinciri).
// Her kayıt, bir önceki kaydın SHA-256 özetini içerir; geçmişteki herhangi bir
// kaydın değiştirilmesi zincirin geri kalanını geçersiz kılar ve doğrulamada yakalanır.
import crypto from 'node:crypto';
import { query } from '../db.js';

export const GENESIS_HASH = '0'.repeat(64);

export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

export function computeHash(prevHash, entry) {
  const payload = canonical({
    seq: Number(entry.id),
    prev: prevHash,
    occurred_at: new Date(entry.occurred_at).toISOString(),
    actor_id: entry.actor_id ?? null,
    actor_name: entry.actor_name,
    action: entry.action,
    entity_type: entry.entity_type,
    entity_id: entry.entity_id == null ? null : String(entry.entity_id),
    summary: entry.summary,
    changes: entry.changes ?? {},
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Bir denetim kaydı ekler. Mutlaka çağıranın işlem (transaction) bağlamında kullanılmalıdır;
 * böylece iş verisi ile log kaydı birlikte yazılır veya birlikte geri alınır.
 */
export async function writeAudit(db, ctx, { action, entityType, entityId, summary, changes = {}, occurredAt }) {
  // Zincirin sırasını korumak için eşzamanlı yazımları serileştir
  await db.query('SELECT pg_advisory_xact_lock(7340021)');
  const last = await db.query('SELECT id, hash FROM audit_logs ORDER BY id DESC LIMIT 1');
  const prevHash = last.rows[0]?.hash ?? GENESIS_HASH;
  const entry = {
    id: (last.rows[0]?.id ?? 0) + 1,
    occurred_at: occurredAt ? new Date(occurredAt) : new Date(),
    actor_id: ctx.actor?.id ?? null,
    actor_name: ctx.actor?.name ?? 'Sistem',
    actor_role: ctx.actor?.role ?? null,
    action,
    entity_type: entityType,
    entity_id: entityId == null ? null : String(entityId),
    summary,
    changes: JSON.parse(JSON.stringify(changes ?? {})),
  };
  const hash = computeHash(prevHash, entry);
  await db.query(
    `INSERT INTO audit_logs
      (id, occurred_at, actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, changes, ip, user_agent, prev_hash, hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14)`,
    [
      entry.id,
      entry.occurred_at.toISOString(),
      entry.actor_id,
      entry.actor_name,
      entry.actor_role,
      entry.action,
      entry.entity_type,
      entry.entity_id,
      entry.summary,
      JSON.stringify(entry.changes),
      ctx.ip ?? null,
      ctx.userAgent ?? null,
      prevHash,
      hash,
    ],
  );
  return hash;
}

export async function verifyChain() {
  const { rows } = await query('SELECT * FROM audit_logs ORDER BY id ASC');
  let prev = GENESIS_HASH;
  let expectedId = 1;
  for (const row of rows) {
    if (row.id !== expectedId) {
      return { valid: false, total: rows.length, brokenAt: row.id, reason: `Sıra numarası kesintisi: #${expectedId} bekleniyordu` };
    }
    expectedId += 1;
    if (row.prev_hash !== prev) {
      return { valid: false, total: rows.length, brokenAt: row.id, reason: 'Önceki kayıt özeti eşleşmiyor' };
    }
    const expected = computeHash(prev, row);
    if (expected !== row.hash) {
      return { valid: false, total: rows.length, brokenAt: row.id, reason: 'Kayıt içeriği değiştirilmiş' };
    }
    prev = row.hash;
  }
  return { valid: true, total: rows.length, headHash: prev, verifiedAt: new Date().toISOString() };
}

/** Basit alan farkı: { alan: { from, to } } */
export function diff(before = {}, after = {}) {
  const out = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    const a = before?.[k];
    const b = after?.[k];
    if (canonical(a) !== canonical(b)) out[k] = { from: a ?? null, to: b ?? null };
  }
  return out;
}
