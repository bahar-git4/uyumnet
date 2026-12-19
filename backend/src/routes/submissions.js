import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { requireRole, validate, HttpError } from '../middleware/auth.js';
import { writeAudit, diff } from '../services/audit.js';
import { storeFile } from '../services/storage.js';
import { enrich, getThresholds, loadSubmission, makeReference, scopeFilter } from '../services/submissions.js';
import { CATEGORIES, OTHER_DOCUMENT, REJECTION_REASONS, STATUSES, dueDateFor, periodLabel } from '../domain.js';

const router = Router();
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Dönem YYYY-AA biçiminde olmalıdır.');
const dataSchema = z.record(z.string(), z.coerce.number().min(0, 'Değer negatif olamaz.').max(1e10));

function assertUnitAccess(user, unitId) {
  if (user.role === 'DATA_ENTRY' && user.unitId && Number(unitId) !== Number(user.unitId)) {
    throw new HttpError(403, 'Yalnızca kendi biriminize ait beyanlar üzerinde işlem yapabilirsiniz.');
  }
}

function sanitizeData(category, data) {
  const allowed = new Set(CATEGORIES[category].fields.map((f) => f.key));
  return Object.fromEntries(Object.entries(data).filter(([k]) => allowed.has(k)));
}

async function getOr404(req) {
  const s = await loadSubmission(Number(req.params.id), req.user.organizationId);
  if (!s) throw new HttpError(404, 'Beyan bulunamadı.');
  assertUnitAccess(req.user, s.unit_id);
  return s;
}

// --- Listeleme --------------------------------------------------------------
router.get('/', async (req, res) => {
  const params = [];
  const where = scopeFilter(req.user, params);
  const { status, category, unit_id, period, q } = req.query;
  if (status) where.push(`s.status = $${params.push(status)}`);
  if (category) where.push(`s.category = $${params.push(category)}`);
  if (unit_id) where.push(`s.unit_id = $${params.push(Number(unit_id))}`);
  if (period) where.push(`s.period = $${params.push(period)}`);
  if (q) where.push(`(s.reference_no ILIKE $${params.push(`%${q}%`)} OR u.name ILIKE $${params.length})`);

  const { rows } = await query(
    `SELECT s.*, u.name AS unit_name, u.code AS unit_code, cu.full_name AS created_by_name,
            COALESCE(o.thresholds, '{}'::jsonb) AS thresholds,
            COALESCE((SELECT json_agg(json_build_object('document_type', e.document_type))
                        FROM evidence_files e WHERE e.submission_id = s.id), '[]'::json) AS evidence_types
       FROM submissions s
       JOIN units u ON u.id = s.unit_id
       JOIN users cu ON cu.id = s.created_by
       LEFT JOIN obligations o ON o.unit_id = s.unit_id AND o.category = s.category
      WHERE ${where.join(' AND ')}
      ORDER BY s.period DESC, s.updated_at DESC
      LIMIT 500`,
    params,
  );
  res.json(
    rows.map(({ evidence_types, thresholds, ...r }) => {
      const e = enrich(r, evidence_types, thresholds);
      return e;
    }),
  );
});

router.get('/:id', async (req, res) => {
  res.json(await getOr404(req));
});

// --- Oluşturma / Güncelleme -------------------------------------------------
const createSchema = z.object({
  unit_id: z.coerce.number().int().positive(),
  category: z.enum(['ENERGY', 'WATER', 'WASTE']),
  period: periodSchema,
  data: dataSchema.default({}),
  notes: z.string().max(2000).optional().nullable(),
});

router.post('/', requireRole('DATA_ENTRY', 'ADMIN'), validate(createSchema), async (req, res) => {
  const { unit_id, category, period, notes } = req.valid;
  assertUnitAccess(req.user, unit_id);
  const unit = (await query('SELECT * FROM units WHERE id = $1 AND organization_id = $2', [unit_id, req.user.organizationId])).rows[0];
  if (!unit) throw new HttpError(404, 'Birim bulunamadı.');
  const exists = await query('SELECT id, reference_no FROM submissions WHERE unit_id = $1 AND category = $2 AND period = $3', [unit_id, category, period]);
  if (exists.rows[0]) {
    throw new HttpError(409, `Bu birim ve dönem için zaten bir beyan mevcut (${exists.rows[0].reference_no}).`, { id: exists.rows[0].id });
  }
  const data = sanitizeData(category, req.valid.data);
  const id = await tx(async (db) => {
    const ins = await db.query(
      `INSERT INTO submissions (reference_no, organization_id, unit_id, category, period, period_type, status, data, notes, due_date, created_by)
       VALUES ('TEMP-' || md5(random()::text), $1, $2, $3, $4, 'MONTHLY', 'DRAFT', $5::jsonb, $6, $7, $8) RETURNING id`,
      [req.user.organizationId, unit_id, category, period, JSON.stringify(data), notes ?? null, dueDateFor(period), req.user.id],
    );
    const newId = ins.rows[0].id;
    const ref = makeReference(category, period, newId);
    await db.query('UPDATE submissions SET reference_no = $1 WHERE id = $2', [ref, newId]);
    await writeAudit(db, req.auditCtx, {
      action: 'SUBMISSION_CREATED',
      entityType: 'submission',
      entityId: newId,
      summary: `${ref} numaralı ${CATEGORIES[category].label} beyanı taslak olarak oluşturuldu (${unit.name}, ${periodLabel(period)})`,
      changes: { status: { from: null, to: 'DRAFT' }, data: { from: null, to: data } },
    });
    return newId;
  });
  res.status(201).json(await loadSubmission(id, req.user.organizationId));
});

const updateSchema = z.object({
  data: dataSchema,
  notes: z.string().max(2000).optional().nullable(),
});

router.put('/:id', requireRole('DATA_ENTRY', 'ADMIN'), validate(updateSchema), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'DRAFT') throw new HttpError(409, 'Yalnızca taslak durumundaki beyanlar düzenlenebilir.');
  const data = sanitizeData(s.category, req.valid.data);
  const changes = diff(s.data, data);
  if ((req.valid.notes ?? null) !== (s.notes ?? null)) changes.notes = { from: s.notes, to: req.valid.notes ?? null };
  await tx(async (db) => {
    await db.query('UPDATE submissions SET data = $1::jsonb, notes = $2, updated_at = now() WHERE id = $3', [
      JSON.stringify(data),
      req.valid.notes ?? null,
      s.id,
    ]);
    if (Object.keys(changes).length) {
      await writeAudit(db, req.auditCtx, {
        action: 'SUBMISSION_UPDATED',
        entityType: 'submission',
        entityId: s.id,
        summary: `${s.reference_no} taslak verileri güncellendi (${Object.keys(changes).length} alan)`,
        changes,
      });
    }
  });
  res.json(await loadSubmission(s.id, req.user.organizationId));
});

// --- Durum makinesi ---------------------------------------------------------
// TASLAK → ONAY BEKLİYOR → ONAYLANDI | REDDEDİLDİ → (revizyon) TASLAK
router.post('/:id/submit', requireRole('DATA_ENTRY', 'ADMIN'), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'DRAFT') throw new HttpError(409, `Beyan "${STATUSES[s.status]}" durumunda; gönderilemez.`);
  const missingFields = CATEGORIES[s.category].fields.filter((f) => s.data[f.key] == null || s.data[f.key] === '');
  if (missingFields.length) {
    throw new HttpError(422, 'Tüm gösterge alanları doldurulmalıdır.', missingFields.map((f) => ({ path: f.key, message: `${f.label} boş` })));
  }
  if (s.evidence.length === 0) throw new HttpError(422, 'Beyan en az bir kanıt belgesi yüklenmeden onaya gönderilemez.');

  await tx(async (db) => {
    await db.query(`UPDATE submissions SET status = 'SUBMITTED', submitted_by = $1, submitted_at = now(), updated_at = now() WHERE id = $2`, [
      req.user.id,
      s.id,
    ]);
    await writeAudit(db, req.auditCtx, {
      action: 'SUBMISSION_SUBMITTED',
      entityType: 'submission',
      entityId: s.id,
      summary: `${s.reference_no} onaya gönderildi (revizyon ${s.revision})`,
      changes: {
        status: { from: 'DRAFT', to: 'SUBMITTED' },
        warnings: {
          from: null,
          to: {
            threshold_breaches: s.breaches.map((b) => `${b.label}: ${b.value} > ${b.limit} ${b.unit}`),
            missing_documents: s.missing_documents,
          },
        },
      },
    });
  });
  res.json(await loadSubmission(s.id, req.user.organizationId));
});

function assertSeparationOfDuties(user, s) {
  if (s.created_by === user.id || s.submitted_by === user.id) {
    throw new HttpError(403, 'Görevler ayrılığı ilkesi gereği kendi hazırladığınız beyanı onaylayamaz veya reddedemezsiniz.');
  }
}

router.post('/:id/approve', requireRole('APPROVER'), validate(z.object({ comment: z.string().max(1000).optional() })), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'SUBMITTED') throw new HttpError(409, 'Yalnızca onay bekleyen beyanlar onaylanabilir.');
  assertSeparationOfDuties(req.user, s);
  await tx(async (db) => {
    await db.query(`UPDATE submissions SET status = 'APPROVED', decided_at = now(), updated_at = now() WHERE id = $1`, [s.id]);
    await db.query(`INSERT INTO approvals (submission_id, revision, decision, comment, decided_by) VALUES ($1,$2,'APPROVED',$3,$4)`, [
      s.id,
      s.revision,
      req.valid.comment ?? null,
      req.user.id,
    ]);
    await writeAudit(db, req.auditCtx, {
      action: 'SUBMISSION_APPROVED',
      entityType: 'submission',
      entityId: s.id,
      summary: `${s.reference_no} onaylandı`,
      changes: { status: { from: 'SUBMITTED', to: 'APPROVED' }, comment: { from: null, to: req.valid.comment ?? null } },
    });
  });
  res.json(await loadSubmission(s.id, req.user.organizationId));
});

const rejectSchema = z.object({
  reason_code: z.enum(Object.keys(REJECTION_REASONS)),
  comment: z.string().trim().min(10, 'Red gerekçesi en az 10 karakter olmalıdır.').max(1000),
});

router.post('/:id/reject', requireRole('APPROVER'), validate(rejectSchema), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'SUBMITTED') throw new HttpError(409, 'Yalnızca onay bekleyen beyanlar reddedilebilir.');
  assertSeparationOfDuties(req.user, s);
  const { reason_code, comment } = req.valid;
  await tx(async (db) => {
    await db.query(`UPDATE submissions SET status = 'REJECTED', decided_at = now(), updated_at = now() WHERE id = $1`, [s.id]);
    await db.query(
      `INSERT INTO approvals (submission_id, revision, decision, reason_code, comment, decided_by) VALUES ($1,$2,'REJECTED',$3,$4,$5)`,
      [s.id, s.revision, reason_code, comment, req.user.id],
    );
    await writeAudit(db, req.auditCtx, {
      action: 'SUBMISSION_REJECTED',
      entityType: 'submission',
      entityId: s.id,
      summary: `${s.reference_no} reddedildi — ${REJECTION_REASONS[reason_code]}`,
      changes: { status: { from: 'SUBMITTED', to: 'REJECTED' }, reason: { from: null, to: { code: reason_code, comment } } },
    });
  });
  res.json(await loadSubmission(s.id, req.user.organizationId));
});

router.post('/:id/revise', requireRole('DATA_ENTRY', 'ADMIN'), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'REJECTED') throw new HttpError(409, 'Yalnızca reddedilen beyanlar revize edilebilir.');
  await tx(async (db) => {
    await db.query(
      `UPDATE submissions SET status = 'DRAFT', revision = revision + 1, submitted_at = NULL, submitted_by = NULL,
              decided_at = NULL, updated_at = now() WHERE id = $1`,
      [s.id],
    );
    await writeAudit(db, req.auditCtx, {
      action: 'SUBMISSION_REVISION_OPENED',
      entityType: 'submission',
      entityId: s.id,
      summary: `${s.reference_no} için revizyon ${s.revision + 1} açıldı`,
      changes: { status: { from: 'REJECTED', to: 'DRAFT' }, revision: { from: s.revision, to: s.revision + 1 } },
    });
  });
  res.json(await loadSubmission(s.id, req.user.organizationId));
});

// --- Kanıt yükleme ----------------------------------------------------------
router.post('/:id/evidence', requireRole('DATA_ENTRY', 'ADMIN'), upload.single('file'), async (req, res) => {
  const s = await getOr404(req);
  if (s.status !== 'DRAFT') throw new HttpError(409, 'Kanıt belgesi yalnızca taslak durumundaki beyanlara eklenebilir.');
  if (!req.file) throw new HttpError(422, 'Yüklenecek dosya seçilmedi.');
  if (!ALLOWED_MIME.has(req.file.mimetype)) throw new HttpError(415, 'Desteklenmeyen dosya türü. PDF, PNG, JPG, CSV veya XLSX yükleyin.');
  const documentType = String(req.body.document_type || '');
  const allowedTypes = [...CATEGORIES[s.category].requiredDocuments, OTHER_DOCUMENT];
  if (!allowedTypes.includes(documentType)) throw new HttpError(422, 'Geçersiz belge türü.');

  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const { sha256, storageKey } = storeFile(req.file.buffer);
  const evidenceId = await tx(async (db) => {
    const v = await db.query('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM evidence_files WHERE submission_id = $1 AND document_type = $2', [
      s.id,
      documentType,
    ]);
    const version = v.rows[0].v;
    const ins = await db.query(
      `INSERT INTO evidence_files (submission_id, document_type, original_name, mime_type, size_bytes, sha256, version, storage_key, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [s.id, documentType, originalName, req.file.mimetype, req.file.size, sha256, version, storageKey, req.user.id],
    );
    await writeAudit(db, req.auditCtx, {
      action: 'EVIDENCE_UPLOADED',
      entityType: 'submission',
      entityId: s.id,
      summary: `${s.reference_no} için "${documentType}" yüklendi (v${version}, ${originalName})`,
      changes: { evidence: { from: null, to: { id: ins.rows[0].id, document_type: documentType, version, sha256, size: req.file.size } } },
    });
    return ins.rows[0].id;
  });
  res.status(201).json({ id: evidenceId, sha256, submission: await loadSubmission(s.id, req.user.organizationId) });
});

export default router;
