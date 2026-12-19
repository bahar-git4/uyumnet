import { Router } from 'express';
import fs from 'node:fs';
import { query, tx } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { writeAudit } from '../services/audit.js';
import { filePath, rehash } from '../services/storage.js';

const router = Router();

async function loadEvidence(req) {
  const { rows } = await query(
    `SELECT e.*, COALESCE(s.organization_id, sp.organization_id) AS organization_id, s.unit_id, s.reference_no, sp.name AS supplier_name
       FROM evidence_files e
       LEFT JOIN submissions s ON s.id = e.submission_id
       LEFT JOIN suppliers sp ON sp.id = e.supplier_id
      WHERE e.id = $1`,
    [Number(req.params.id)],
  );
  const e = rows[0];
  if (!e || e.organization_id !== req.user.organizationId) throw new HttpError(404, 'Belge bulunamadı.');
  if (req.user.role === 'DATA_ENTRY' && e.unit_id && e.unit_id !== req.user.unitId) throw new HttpError(403, 'Bu belgeye erişim yetkiniz yok.');
  return e;
}

router.get('/:id/download', async (req, res) => {
  const e = await loadEvidence(req);
  const full = filePath(e.storage_key);
  if (!fs.existsSync(full)) throw new HttpError(410, 'Belge depolama alanında bulunamadı.');
  await tx((db) =>
    writeAudit(db, req.auditCtx, {
      action: 'EVIDENCE_DOWNLOADED',
      entityType: e.submission_id ? 'submission' : 'supplier',
      entityId: e.submission_id ?? e.supplier_id,
      summary: `"${e.original_name}" (v${e.version}) belgesi indirildi`,
      changes: { evidence_id: { from: null, to: e.id } },
    }),
  );
  res.setHeader('Content-Type', e.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(e.original_name)}`);
  res.setHeader('X-Content-SHA256', e.sha256);
  fs.createReadStream(full).pipe(res);
});

// Saklanan dosyanın özeti yeniden hesaplanır ve kayıtlı özetle karşılaştırılır
router.get('/:id/verify', async (req, res) => {
  const e = await loadEvidence(req);
  const actual = rehash(e.storage_key);
  res.json({
    id: e.id,
    recorded_sha256: e.sha256,
    actual_sha256: actual,
    intact: actual === e.sha256,
    checked_at: new Date().toISOString(),
  });
});

export default router;
