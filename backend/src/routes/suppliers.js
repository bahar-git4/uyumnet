import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { HttpError, requireRole, validate } from '../middleware/auth.js';
import { writeAudit } from '../services/audit.js';
import { supplierCompliance } from '../services/compliance.js';
import { storeFile } from '../services/storage.js';
import { upload } from './submissions.js';
import { SUPPLIER_DOCUMENTS } from '../domain.js';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------------------
// Kurum içi tedarikçi yönetimi
// ---------------------------------------------------------------------------
export const suppliersRouter = Router();

suppliersRouter.get('/', async (req, res) => {
  res.json(await supplierCompliance(req.user.organizationId));
});

suppliersRouter.get('/:id', async (req, res) => {
  const all = await supplierCompliance(req.user.organizationId);
  const s = all.find((x) => x.id === Number(req.params.id));
  if (!s) throw new HttpError(404, 'Tedarikçi bulunamadı.');
  const history = (
    await query(
      `SELECT e.id, e.document_type, e.original_name, e.version, e.sha256, e.valid_until, e.uploaded_via, e.created_at, e.size_bytes,
              u.full_name AS uploaded_by_name
         FROM evidence_files e LEFT JOIN users u ON u.id = e.uploaded_by
        WHERE e.supplier_id = $1 ORDER BY e.created_at DESC`,
      [s.id],
    )
  ).rows;
  const links = (
    await query(
      `SELECT l.id, l.mode, l.document_type, l.note, l.expires_at, l.used_at, l.revoked_at, l.access_count, l.created_at,
              u.full_name AS created_by_name
         FROM supplier_links l JOIN users u ON u.id = l.created_by
        WHERE l.supplier_id = $1 ORDER BY l.created_at DESC`,
      [s.id],
    )
  ).rows;
  res.json({ ...s, history, links });
});

const linkSchema = z.object({
  mode: z.enum(['VIEW', 'UPLOAD']),
  document_type: z.enum(SUPPLIER_DOCUMENTS).optional(),
  note: z.string().max(500).optional(),
  expires_in_days: z.coerce.number().int().min(1).max(30).default(7),
});

suppliersRouter.post('/:id/links', requireRole('ADMIN', 'APPROVER'), validate(linkSchema), async (req, res) => {
  const s = (await query('SELECT * FROM suppliers WHERE id = $1 AND organization_id = $2', [Number(req.params.id), req.user.organizationId])).rows[0];
  if (!s) throw new HttpError(404, 'Tedarikçi bulunamadı.');
  const { mode, document_type, note, expires_in_days } = req.valid;
  if (mode === 'UPLOAD' && !document_type) throw new HttpError(422, 'Yükleme bağlantısı için talep edilen belge türü seçilmelidir.');
  const token = crypto.randomBytes(24).toString('base64url');
  const link = await tx(async (db) => {
    const ins = await db.query(
      `INSERT INTO supplier_links (supplier_id, token_hash, mode, document_type, note, expires_at, created_by)
       VALUES ($1,$2,$3,$4,$5, now() + ($6 || ' days')::interval, $7) RETURNING id, expires_at`,
      [s.id, sha256(token), mode, document_type ?? null, note ?? null, String(expires_in_days), req.user.id],
    );
    await writeAudit(db, req.auditCtx, {
      action: 'SUPPLIER_LINK_CREATED',
      entityType: 'supplier',
      entityId: s.id,
      summary:
        mode === 'UPLOAD'
          ? `${s.name} için tek seferlik belge yükleme bağlantısı oluşturuldu (${document_type})`
          : `${s.name} için salt-okunur uyum durumu bağlantısı oluşturuldu`,
      changes: { link: { from: null, to: { id: ins.rows[0].id, mode, document_type: document_type ?? null, expires_in_days } } },
    });
    return ins.rows[0];
  });
  // Bağlantı, isteğin geldiği arayüz adresiyle üretilir (yalnızca izinli yerel kökenler)
  const origin = req.get('origin');
  const base = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    ? origin
    : process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  // Token yalnızca bir kez gösterilir; veritabanında yalnızca özeti saklanır.
  res.status(201).json({ id: link.id, url: `${base}/dis/${token}`, expires_at: link.expires_at });
});

suppliersRouter.post('/links/:linkId/revoke', requireRole('ADMIN', 'APPROVER'), async (req, res) => {
  const l = (
    await query(
      `SELECT l.*, s.name FROM supplier_links l JOIN suppliers s ON s.id = l.supplier_id WHERE l.id = $1 AND s.organization_id = $2`,
      [Number(req.params.linkId), req.user.organizationId],
    )
  ).rows[0];
  if (!l) throw new HttpError(404, 'Bağlantı bulunamadı.');
  await tx(async (db) => {
    await db.query('UPDATE supplier_links SET revoked_at = now() WHERE id = $1', [l.id]);
    await writeAudit(db, req.auditCtx, {
      action: 'SUPPLIER_LINK_REVOKED',
      entityType: 'supplier',
      entityId: l.supplier_id,
      summary: `${l.name} için dış paydaş bağlantısı iptal edildi`,
    });
  });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Dış paydaş (kimlik doğrulamasız, token ile) uç noktaları
// ---------------------------------------------------------------------------
export const publicRouter = Router();

async function resolveLink(token) {
  const { rows } = await query(
    `SELECT l.*, s.name AS supplier_name, s.organization_id, s.category AS supplier_category, o.name AS organization_name
       FROM supplier_links l
       JOIN suppliers s ON s.id = l.supplier_id
       JOIN organizations o ON o.id = s.organization_id
      WHERE l.token_hash = $1`,
    [sha256(token)],
  );
  const l = rows[0];
  if (!l) throw new HttpError(404, 'Bağlantı geçersiz.');
  if (l.revoked_at) throw new HttpError(410, 'Bu bağlantı kurum tarafından iptal edilmiştir.');
  if (new Date(l.expires_at) < new Date()) throw new HttpError(410, 'Bu bağlantının geçerlilik süresi dolmuştur.');
  return l;
}

const externalCtx = (req, l) => ({
  ...req.auditCtx,
  actor: { id: null, name: `Dış paydaş: ${l.supplier_name}`, role: 'EXTERNAL' },
});

publicRouter.get('/links/:token', async (req, res) => {
  const l = await resolveLink(req.params.token);
  await tx(async (db) => {
    await db.query('UPDATE supplier_links SET access_count = access_count + 1 WHERE id = $1', [l.id]);
    await writeAudit(db, externalCtx(req, l), {
      action: 'SUPPLIER_LINK_ACCESSED',
      entityType: 'supplier',
      entityId: l.supplier_id,
      summary: `${l.supplier_name} dış paydaş bağlantısını görüntüledi`,
    });
  });
  const compliance = (await supplierCompliance(l.organization_id)).find((s) => s.id === l.supplier_id);
  res.json({
    organization_name: l.organization_name,
    supplier_name: l.supplier_name,
    supplier_category: l.supplier_category,
    mode: l.mode,
    document_type: l.document_type,
    note: l.note,
    expires_at: l.expires_at,
    used_at: l.used_at,
    score: compliance.score,
    documents: compliance.documents.map((d) => ({
      document_type: d.document_type,
      status: d.status,
      valid_until: d.document?.valid_until ?? null,
      version: d.document?.version ?? null,
      uploaded_at: d.document?.created_at ?? null,
    })),
  });
});

publicRouter.post('/links/:token/upload', upload.single('file'), async (req, res) => {
  const l = await resolveLink(req.params.token);
  if (l.mode !== 'UPLOAD') throw new HttpError(403, 'Bu bağlantı yalnızca görüntüleme yetkisine sahiptir.');
  if (l.used_at) throw new HttpError(410, 'Bu tek seferlik bağlantı daha önce kullanılmıştır.');
  if (!req.file) throw new HttpError(422, 'Yüklenecek dosya seçilmedi.');
  if (req.file.mimetype !== 'application/pdf' && !req.file.mimetype.startsWith('image/')) {
    throw new HttpError(415, 'Yalnızca PDF veya görüntü dosyası yüklenebilir.');
  }
  const validUntil = String(req.body.valid_until || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw new HttpError(422, 'Belgenin geçerlilik bitiş tarihi zorunludur.');

  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const { sha256: hash, storageKey } = storeFile(req.file.buffer);
  const result = await tx(async (db) => {
    // Tek kullanımlık bağlantıyı atomik olarak tüket
    const claim = await db.query('UPDATE supplier_links SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id', [l.id]);
    if (!claim.rows[0]) throw new HttpError(410, 'Bu tek seferlik bağlantı daha önce kullanılmıştır.');
    const v = await db.query('SELECT COALESCE(MAX(version),0)+1 AS v FROM evidence_files WHERE supplier_id = $1 AND document_type = $2', [
      l.supplier_id,
      l.document_type,
    ]);
    const version = v.rows[0].v;
    await db.query(
      `INSERT INTO evidence_files (supplier_id, document_type, original_name, mime_type, size_bytes, sha256, version, storage_key, valid_until, uploaded_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SUPPLIER_LINK')`,
      [l.supplier_id, l.document_type, originalName, req.file.mimetype, req.file.size, hash, version, storageKey, validUntil],
    );
    await writeAudit(db, externalCtx(req, l), {
      action: 'SUPPLIER_EVIDENCE_UPLOADED',
      entityType: 'supplier',
      entityId: l.supplier_id,
      summary: `${l.supplier_name} tek seferlik bağlantı ile "${l.document_type}" yükledi (v${version})`,
      changes: { evidence: { from: null, to: { document_type: l.document_type, version, sha256: hash, valid_until: validUntil } } },
    });
    return { version };
  });
  res.status(201).json({ ok: true, sha256: hash, version: result.version, received_at: new Date().toISOString() });
});
