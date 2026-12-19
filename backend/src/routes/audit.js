import { Router } from 'express';
import { query, tx } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { verifyChain, writeAudit } from '../services/audit.js';
import { toCsv } from '../services/csv.js';

const router = Router();

function buildFilter(q) {
  const params = [];
  const where = ['1=1'];
  if (q.entity_type) where.push(`entity_type = $${params.push(q.entity_type)}`);
  if (q.entity_id) where.push(`entity_id = $${params.push(String(q.entity_id))}`);
  if (q.action) where.push(`action = $${params.push(q.action)}`);
  if (q.actor_id) where.push(`actor_id = $${params.push(Number(q.actor_id))}`);
  if (q.from) where.push(`occurred_at >= $${params.push(q.from)}::date`);
  if (q.to) where.push(`occurred_at < ($${params.push(q.to)}::date + 1)`);
  if (q.q) where.push(`(summary ILIKE $${params.push(`%${q.q}%`)} OR actor_name ILIKE $${params.length})`);
  return { where: where.join(' AND '), params };
}

// Bir beyanın geçmişi: beyanı görebilen herkes görebilir
router.get('/entity/:type/:id', async (req, res) => {
  const { rows } = await query(
    `SELECT id, occurred_at, actor_name, actor_role, action, summary, changes, hash FROM audit_logs
      WHERE entity_type = $1 AND entity_id = $2 ORDER BY id DESC`,
    [req.params.type, req.params.id],
  );
  res.json(rows);
});

router.use(requireRole('ADMIN', 'AUDITOR', 'APPROVER'));

router.get('/', async (req, res) => {
  const { where, params } = buildFilter(req.query);
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = Number(req.query.offset) || 0;
  const total = (await query(`SELECT count(*)::int AS n FROM audit_logs WHERE ${where}`, params)).rows[0].n;
  const { rows } = await query(
    `SELECT * FROM audit_logs WHERE ${where} ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  const actions = (await query('SELECT DISTINCT action FROM audit_logs ORDER BY action')).rows.map((r) => r.action);
  res.json({ total, rows, actions });
});

router.get('/verify', async (req, res) => {
  const result = await verifyChain();
  await tx((db) =>
    writeAudit(db, req.auditCtx, {
      action: 'AUDIT_CHAIN_VERIFIED',
      entityType: 'audit_log',
      summary: result.valid
        ? `Denetim izi zincir bütünlüğü doğrulandı (${result.total} kayıt)`
        : `Denetim izi zincirinde bozulma tespit edildi (kayıt #${result.brokenAt})`,
      changes: { result: { from: null, to: { valid: result.valid, total: result.total } } },
    }),
  );
  res.json(result);
});

router.get('/export.csv', async (req, res) => {
  const { where, params } = buildFilter(req.query);
  const { rows } = await query(`SELECT * FROM audit_logs WHERE ${where} ORDER BY id ASC`, params);
  await tx((db) =>
    writeAudit(db, req.auditCtx, {
      action: 'EXPORT_AUDIT_CSV',
      entityType: 'report',
      summary: `Denetim izi CSV olarak dışa aktarıldı (${rows.length} kayıt)`,
    }),
  );
  const csv = toCsv(
    ['Kayıt No', 'Zaman', 'Kullanıcı', 'Rol', 'İşlem', 'Nesne', 'Nesne No', 'Açıklama', 'Değişiklikler', 'IP', 'Önceki Özet', 'Kayıt Özeti'],
    rows.map((r) => [
      r.id,
      new Date(r.occurred_at).toISOString(),
      r.actor_name,
      r.actor_role,
      r.action,
      r.entity_type,
      r.entity_id,
      r.summary,
      JSON.stringify(r.changes),
      r.ip,
      r.prev_hash,
      r.hash,
    ]),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="uyumnet-denetim-izi-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

export default router;
