import { Router } from 'express';
import { query, tx } from '../db.js';
import { computeDashboard } from '../services/compliance.js';
import { verifyChain, writeAudit } from '../services/audit.js';
import { toCsv } from '../services/csv.js';
import { enrich, scopeFilter } from '../services/submissions.js';
import { CATEGORIES, EMISSION_FACTORS, OTHER_DOCUMENT, REJECTION_REASONS, ROLES, STATUSES, SUPPLIER_DOCUMENTS } from '../domain.js';

export const metaRouter = Router();
metaRouter.get('/', (req, res) => {
  res.json({
    roles: ROLES,
    statuses: STATUSES,
    categories: CATEGORIES,
    otherDocument: OTHER_DOCUMENT,
    rejectionReasons: REJECTION_REASONS,
    supplierDocuments: SUPPLIER_DOCUMENTS,
    emissionFactors: EMISSION_FACTORS,
  });
});

export const dashboardRouter = Router();
dashboardRouter.get('/', async (req, res) => {
  res.json(await computeDashboard(req.user.organizationId));
});

export const reportsRouter = Router();

// Tek tıkla yönetici özet raporu verisi
reportsRouter.get('/summary', async (req, res) => {
  const org = (await query('SELECT * FROM organizations WHERE id = $1', [req.user.organizationId])).rows[0];
  const dashboard = await computeDashboard(req.user.organizationId);
  const chain = await verifyChain();
  const recentDecisions = (
    await query(
      `SELECT a.decision, a.reason_code, a.comment, a.decided_at, s.reference_no, s.category, s.period, un.name AS unit_name, u.full_name AS decided_by_name
         FROM approvals a JOIN submissions s ON s.id = a.submission_id JOIN units un ON un.id = s.unit_id JOIN users u ON u.id = a.decided_by
        WHERE s.organization_id = $1 ORDER BY a.decided_at DESC LIMIT 10`,
      [req.user.organizationId],
    )
  ).rows.map((r) => ({ ...r, reason_label: r.reason_code ? REJECTION_REASONS[r.reason_code] : null, category_label: CATEGORIES[r.category].label }));
  await tx((db) =>
    writeAudit(db, req.auditCtx, {
      action: 'REPORT_GENERATED',
      entityType: 'report',
      summary: 'Yönetici uyum özet raporu oluşturuldu',
    }),
  );
  res.json({
    organization: org,
    prepared_by: req.user.name,
    prepared_role: ROLES[req.user.role],
    dashboard,
    chain,
    recentDecisions,
    emissionFactors: EMISSION_FACTORS,
  });
});

reportsRouter.get('/submissions.csv', async (req, res) => {
  const params = [];
  const where = scopeFilter(req.user, params);
  const { rows } = await query(
    `SELECT s.*, u.name AS unit_name, u.code AS unit_code, COALESCE(o.thresholds,'{}'::jsonb) AS thresholds,
            COALESCE((SELECT json_agg(json_build_object('document_type', e.document_type)) FROM evidence_files e WHERE e.submission_id = s.id), '[]'::json) AS ev
       FROM submissions s JOIN units u ON u.id = s.unit_id
       LEFT JOIN obligations o ON o.unit_id = s.unit_id AND o.category = s.category
      WHERE ${where.join(' AND ')} ORDER BY s.period, u.code, s.category`,
    params,
  );
  const allFields = Object.entries(CATEGORIES).flatMap(([, c]) => c.fields);
  const headers = [
    'Referans No',
    'Dönem',
    'Birim Kodu',
    'Birim',
    'Kategori',
    'Durum',
    'Revizyon',
    'Son Tarih',
    'Gönderim',
    ...allFields.map((f) => `${f.label} (${f.unit})`),
    'tCO2e',
    'Eşik Aşımı',
    'Eksik Belge',
  ];
  const data = rows.map((r) => {
    const e = enrich(r, r.ev, r.thresholds);
    return [
      r.reference_no,
      r.period,
      r.unit_code,
      r.unit_name,
      CATEGORIES[r.category].label,
      STATUSES[r.status],
      r.revision,
      r.due_date,
      r.submitted_at ? new Date(r.submitted_at).toISOString().slice(0, 10) : '',
      ...allFields.map((f) => (r.data[f.key] ?? '') === '' ? '' : String(r.data[f.key]).replace('.', ',')),
      e.metrics.co2e_t != null ? String(e.metrics.co2e_t).replace('.', ',') : '',
      e.breaches.map((b) => b.label).join(' | '),
      e.missing_documents.join(' | '),
    ];
  });
  await tx((db) =>
    writeAudit(db, req.auditCtx, {
      action: 'EXPORT_SUBMISSIONS_CSV',
      entityType: 'report',
      summary: `Beyan listesi CSV olarak dışa aktarıldı (${rows.length} kayıt)`,
    }),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="uyumnet-beyanlar-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(toCsv(headers, data));
});
