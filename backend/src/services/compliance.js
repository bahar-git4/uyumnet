// Risk ve uyum skoru hesaplamaları
import { query } from '../db.js';
import { CATEGORIES, computeMetrics, missingDocuments, periodLabel, recentPeriods, thresholdBreaches, todayISO, dueDateFor } from '../domain.js';

const WEIGHTS = { overdue: 15, breach: 8, missingEvidence: 10, rejected: 5 };

export function riskLevel(score) {
  if (score >= 85) return { code: 'LOW', label: 'Düşük' };
  if (score >= 70) return { code: 'MEDIUM', label: 'Orta' };
  return { code: 'HIGH', label: 'Yüksek' };
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function supplierCompliance(organizationId) {
  const suppliers = (await query('SELECT * FROM suppliers WHERE organization_id = $1 ORDER BY name', [organizationId])).rows;
  const docs = (
    await query(
      `SELECT DISTINCT ON (e.supplier_id, e.document_type) e.supplier_id, e.document_type, e.valid_until, e.version, e.created_at, e.id, e.sha256, e.uploaded_via
         FROM evidence_files e JOIN suppliers s ON s.id = e.supplier_id
        WHERE s.organization_id = $1
        ORDER BY e.supplier_id, e.document_type, e.version DESC`,
      [organizationId],
    )
  ).rows;
  const today = todayISO();
  const soon = addDays(today, 30);
  return suppliers.map((s) => {
    const items = s.required_documents.map((type) => {
      const d = docs.find((x) => x.supplier_id === s.id && x.document_type === type);
      let status = 'MISSING';
      if (d) status = !d.valid_until ? 'VALID' : d.valid_until < today ? 'EXPIRED' : d.valid_until <= soon ? 'EXPIRING' : 'VALID';
      return { document_type: type, status, document: d ?? null };
    });
    const pts = items.reduce((a, i) => a + (i.status === 'VALID' ? 1 : i.status === 'EXPIRING' ? 0.5 : 0), 0);
    const score = items.length ? Math.round((pts / items.length) * 100) : 100;
    return { ...s, documents: items, score, risk: riskLevel(score) };
  });
}

export async function computeDashboard(organizationId) {
  const today = todayISO();
  const periods = recentPeriods(3);
  const year = today.slice(0, 4);

  const units = (await query('SELECT * FROM units WHERE organization_id = $1 AND is_active ORDER BY code', [organizationId])).rows;
  const obligations = (
    await query('SELECT o.* FROM obligations o JOIN units u ON u.id = o.unit_id WHERE u.organization_id = $1', [organizationId])
  ).rows;
  const subs = (
    await query(
      `SELECT s.id, s.reference_no, s.unit_id, s.category, s.period, s.status, s.data, s.due_date, s.submitted_at,
              COALESCE((SELECT json_agg(json_build_object('document_type', e.document_type)) FROM evidence_files e WHERE e.submission_id = s.id), '[]'::json) AS evidence
         FROM submissions s WHERE s.organization_id = $1`,
      [organizationId],
    )
  ).rows;

  const alerts = [];
  const unitStats = units.map((u) => ({ unit: u, overdue: 0, breach: 0, missingEvidence: 0, rejected: 0, pending: 0 }));
  const statFor = (unitId) => unitStats.find((x) => x.unit.id === unitId);

  // 1) Geciken / eksik beyanlar
  for (const o of obligations) {
    const unit = units.find((u) => u.id === o.unit_id);
    if (!unit) continue;
    for (const p of periods) {
      const s = subs.find((x) => x.unit_id === o.unit_id && x.category === o.category && x.period === p);
      const due = dueDateFor(p);
      const delivered = s && (s.status === 'SUBMITTED' || s.status === 'APPROVED');
      if (!delivered && due < today) {
        statFor(unit.id).overdue += 1;
        const days = Math.round((new Date(today) - new Date(due)) / 86400000);
        alerts.push({
          severity: days > 30 ? 'critical' : 'high',
          type: 'OVERDUE',
          unit: unit.name,
          title: `${CATEGORIES[o.category].label} beyanı gecikti`,
          message: `${periodLabel(p)} dönemi beyanı son tarih ${due} itibarıyla ${days} gündür bekleniyor${s ? ` (durum: ${s.status === 'REJECTED' ? 'reddedildi, revizyon bekleniyor' : 'taslak'})` : ''}.`,
          submissionId: s?.id ?? null,
        });
      }
    }
  }

  // 2) Eşik aşımları, eksik kanıtlar, reddedilenler
  for (const s of subs) {
    if (!periods.includes(s.period)) continue;
    const st = statFor(s.unit_id);
    if (!st) continue;
    const o = obligations.find((x) => x.unit_id === s.unit_id && x.category === s.category);
    if (s.status === 'SUBMITTED') st.pending += 1;
    if (s.status === 'REJECTED') st.rejected += 1;
    if (s.status !== 'DRAFT') {
      for (const b of thresholdBreaches(s.category, s.data, o?.thresholds)) {
        st.breach += 1;
        alerts.push({
          severity: b.exceedPct > 20 ? 'high' : 'medium',
          type: 'THRESHOLD',
          unit: st.unit.name,
          title: `Eşik aşımı: ${b.label}`,
          message: `${s.reference_no} — ${b.value.toLocaleString('tr-TR')} ${b.unit} (eşik ${b.limit.toLocaleString('tr-TR')} ${b.unit}, %${b.exceedPct} üzerinde).`,
          submissionId: s.id,
        });
      }
    }
    if (s.status === 'SUBMITTED') {
      const missing = missingDocuments(s.category, s.evidence);
      if (missing.length) {
        st.missingEvidence += 1;
        alerts.push({
          severity: 'medium',
          type: 'MISSING_EVIDENCE',
          unit: st.unit.name,
          title: 'Eksik kanıt belgesi',
          message: `${s.reference_no} onayda; eksik belge: ${missing.join(', ')}.`,
          submissionId: s.id,
        });
      }
    }
  }

  const unitScores = unitStats.map((st) => {
    const score = Math.max(
      0,
      100 - st.overdue * WEIGHTS.overdue - st.breach * WEIGHTS.breach - st.missingEvidence * WEIGHTS.missingEvidence - st.rejected * WEIGHTS.rejected,
    );
    return {
      unit_id: st.unit.id,
      unit_code: st.unit.code,
      unit_name: st.unit.name,
      responsible: st.unit.responsible,
      overdue: st.overdue,
      breaches: st.breach,
      missing_evidence: st.missingEvidence,
      rejected: st.rejected,
      pending: st.pending,
      score,
      risk: riskLevel(score),
    };
  });

  const suppliers = await supplierCompliance(organizationId);
  for (const sp of suppliers) {
    for (const d of sp.documents) {
      if (d.status === 'EXPIRED' || d.status === 'MISSING') {
        alerts.push({
          severity: 'medium',
          type: 'SUPPLIER',
          unit: sp.name,
          title: d.status === 'EXPIRED' ? 'Tedarikçi belgesinin süresi doldu' : 'Tedarikçi belgesi eksik',
          message: `${d.document_type}${d.document?.valid_until ? ` (geçerlilik: ${d.document.valid_until})` : ''}.`,
          supplierId: sp.id,
        });
      }
    }
  }

  const internalScore = unitScores.length ? Math.round(unitScores.reduce((a, u) => a + u.score, 0) / unitScores.length) : 100;
  const supplierScore = suppliers.length ? Math.round(suppliers.reduce((a, s) => a + s.score, 0) / suppliers.length) : 100;
  const overallScore = Math.round(internalScore * 0.7 + supplierScore * 0.3);

  // 3) Yıllık eğilimler (onaylanmış + onay bekleyen)
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((p) => p <= today.slice(0, 7));
  const trend = months.map((p) => {
    const inP = subs.filter((s) => s.period === p && (s.status === 'APPROVED' || s.status === 'SUBMITTED'));
    const sum = (cat, fn) => inP.filter((s) => s.category === cat).reduce((a, s) => a + fn(s), 0);
    return {
      period: p,
      label: periodLabel(p).split(' ')[0].slice(0, 3),
      co2e_t: Math.round(sum('ENERGY', (s) => computeMetrics('ENERGY', s.data).co2e_t) * 10) / 10,
      water_m3: sum('WATER', (s) => computeMetrics('WATER', s.data).total_withdrawal_m3),
      waste_kg: sum('WASTE', (s) => computeMetrics('WASTE', s.data).total_kg),
    };
  });

  const yearSubs = subs.filter((s) => s.period.startsWith(year));
  const sevOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  alerts.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  return {
    generated_at: new Date().toISOString(),
    periods: periods.map((p) => ({ period: p, label: periodLabel(p) })),
    scores: { overall: overallScore, internal: internalScore, supplier: supplierScore, risk: riskLevel(overallScore) },
    kpis: {
      total: yearSubs.length,
      approved: yearSubs.filter((s) => s.status === 'APPROVED').length,
      pending: subs.filter((s) => s.status === 'SUBMITTED').length,
      rejected: yearSubs.filter((s) => s.status === 'REJECTED').length,
      drafts: subs.filter((s) => s.status === 'DRAFT').length,
      overdue: unitScores.reduce((a, u) => a + u.overdue, 0),
      breaches: unitScores.reduce((a, u) => a + u.breaches, 0),
      co2e_ytd: Math.round(trend.reduce((a, t) => a + t.co2e_t, 0) * 10) / 10,
      water_ytd: trend.reduce((a, t) => a + t.water_m3, 0),
      waste_ytd: trend.reduce((a, t) => a + t.waste_kg, 0),
    },
    units: unitScores,
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, category: s.category, score: s.score, risk: s.risk })),
    alerts,
    trend,
  };
}
