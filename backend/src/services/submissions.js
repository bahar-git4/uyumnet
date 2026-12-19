import { query } from '../db.js';
import { CATEGORIES, computeMetrics, missingDocuments, thresholdBreaches, STATUSES, periodLabel } from '../domain.js';

const CODE = { ENERGY: 'ENR', WATER: 'SU', WASTE: 'ATK' };

export function makeReference(category, period, id) {
  return `UYN-${period.slice(0, 4)}-${CODE[category]}-${String(id).padStart(5, '0')}`;
}

export async function getThresholds(db, unitId, category) {
  const { rows } = await db.query('SELECT thresholds FROM obligations WHERE unit_id = $1 AND category = $2', [unitId, category]);
  return rows[0]?.thresholds ?? {};
}

export function enrich(row, evidence = [], thresholds = {}) {
  return {
    ...row,
    status_label: STATUSES[row.status],
    category_label: CATEGORIES[row.category]?.label,
    period_label: periodLabel(row.period),
    metrics: computeMetrics(row.category, row.data),
    breaches: thresholdBreaches(row.category, row.data, thresholds),
    missing_documents: missingDocuments(row.category, evidence),
    evidence_count: evidence.length,
  };
}

export async function loadSubmission(id, organizationId) {
  const { rows } = await query(
    `SELECT s.*, u.name AS unit_name, u.code AS unit_code,
            cu.full_name AS created_by_name, su.full_name AS submitted_by_name
       FROM submissions s
       JOIN units u ON u.id = s.unit_id
       JOIN users cu ON cu.id = s.created_by
       LEFT JOIN users su ON su.id = s.submitted_by
      WHERE s.id = $1 AND s.organization_id = $2`,
    [id, organizationId],
  );
  const s = rows[0];
  if (!s) return null;
  const evidence = (
    await query(
      `SELECT e.id, e.document_type, e.original_name, e.mime_type, e.size_bytes, e.sha256, e.version,
              e.created_at, e.uploaded_via, us.full_name AS uploaded_by_name
         FROM evidence_files e LEFT JOIN users us ON us.id = e.uploaded_by
        WHERE e.submission_id = $1 ORDER BY e.document_type, e.version DESC`,
      [id],
    )
  ).rows;
  const approvals = (
    await query(
      `SELECT a.*, u.full_name AS decided_by_name FROM approvals a JOIN users u ON u.id = a.decided_by
        WHERE a.submission_id = $1 ORDER BY a.decided_at DESC`,
      [id],
    )
  ).rows;
  const thresholds = await getThresholds({ query }, s.unit_id, s.category);
  return { ...enrich(s, evidence, thresholds), thresholds, evidence, approvals };
}

/** Rol ve birime göre görünürlük filtresi */
export function scopeFilter(user, params, alias = 's') {
  const where = [`${alias}.organization_id = $${params.push(user.organizationId)}`];
  if (user.role === 'DATA_ENTRY' && user.unitId) where.push(`${alias}.unit_id = $${params.push(user.unitId)}`);
  return where;
}
