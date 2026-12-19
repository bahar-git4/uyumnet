import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertOctagon, CalendarClock, CheckCircle2, Clock, Factory, FileWarning, Gauge } from 'lucide-react';
import { api } from '../api';
import { BarChart, Card, Empty, Loading, Notice, RiskBadge, ScoreBar, ScoreRing, fmtDateTime, fmtNum, useAsync } from '../components/ui';
import type { Dashboard } from '../types';

const ALERT_TYPE: Record<string, string> = {
  OVERDUE: 'Geciken beyan',
  THRESHOLD: 'Eşik aşımı',
  MISSING_EVIDENCE: 'Eksik kanıt',
  SUPPLIER: 'Tedarikçi',
};

export default function DashboardPage() {
  const { data, loading, error } = useAsync(() => api.get<Dashboard>('/dashboard'), []);
  const [metric, setMetric] = useState<'co2e_t' | 'water_m3' | 'waste_kg'>('co2e_t');
  const [alertFilter, setAlertFilter] = useState<string>('');
  const nav = useNavigate();

  if (loading) return <Loading />;
  if (error || !data) return <Notice kind="error">{error}</Notice>;
  const { kpis, scores } = data;
  const alerts = data.alerts.filter((a) => !alertFilter || a.type === alertFilter);
  const metricUnit = { co2e_t: 'tCO₂e', water_m3: 'm³', waste_kg: 'kg' }[metric];

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Gösterge Paneli</h1>
          <p>
            Değerlendirme dönemi: {data.periods.map((p) => p.label).reverse().join(', ')} · Son güncelleme {fmtDateTime(data.generated_at)}
          </p>
        </div>
        <div className="row">
          <Link className="btn" to="/raporlar">Özet raporu oluştur</Link>
        </div>
      </div>

      <div className="grid g-main">
        <Card title="Kurumsal Uyum Skoru" subtitle="Son 3 dönem; birim beyanları (%70) ve tedarikçi uyumu (%30)">
          <div className="row" style={{ gap: 28, alignItems: 'center' }}>
            <ScoreRing value={scores.overall} />
            <div className="stack-sm grow">
              <div className="row">
                <RiskBadge risk={scores.risk} />
              </div>
              <div className="small muted" style={{ marginTop: 6 }}>Birim beyan uyumu</div>
              <ScoreBar value={scores.internal} />
              <div className="small muted" style={{ marginTop: 6 }}>Tedarikçi belge uyumu</div>
              <ScoreBar value={scores.supplier} />
              <div className="small muted" style={{ marginTop: 8 }}>
                Puanlama: geciken beyan −15, eksik kanıt −10, eşik aşımı −8, red −5 (birim başına, 100 üzerinden).
              </div>
            </div>
          </div>
        </Card>
        <div className="grid g2">
          <div className="card kpi warn">
            <div className="kpi-label"><Clock size={14} /> Onay bekleyen</div>
            <div className="kpi-value">{kpis.pending}</div>
            <div className="kpi-foot"><Link to="/onay-kuyrugu">Onay kuyruğuna git →</Link></div>
          </div>
          <div className="card kpi danger">
            <div className="kpi-label"><CalendarClock size={14} /> Geciken beyan</div>
            <div className="kpi-value">{kpis.overdue}</div>
            <div className="kpi-foot">Son tarihi geçmiş yükümlülük</div>
          </div>
          <div className="card kpi warn">
            <div className="kpi-label"><AlertOctagon size={14} /> Eşik aşımı</div>
            <div className="kpi-value">{kpis.breaches}</div>
            <div className="kpi-foot">Son 3 dönemde</div>
          </div>
          <div className="card kpi">
            <div className="kpi-label"><CheckCircle2 size={14} /> Onaylanan</div>
            <div className="kpi-value">
              {kpis.approved}
              <small>/ {kpis.total}</small>
            </div>
            <div className="kpi-foot">2026 yılı beyanları</div>
          </div>
        </div>
      </div>

      <div className="grid g3">
        <div className="card kpi">
          <div className="kpi-label"><Factory size={14} /> Kapsam 1-2 emisyon (YTD)</div>
          <div className="kpi-value">{fmtNum(kpis.co2e_ytd, 1)}<small>tCO₂e</small></div>
        </div>
        <div className="card kpi">
          <div className="kpi-label"><Gauge size={14} /> Toplam su çekimi (YTD)</div>
          <div className="kpi-value">{fmtNum(kpis.water_ytd)}<small>m³</small></div>
        </div>
        <div className="card kpi">
          <div className="kpi-label"><FileWarning size={14} /> Toplam atık (YTD)</div>
          <div className="kpi-value">{fmtNum(Math.round(kpis.waste_ytd / 1000))}<small>ton</small></div>
        </div>
      </div>

      <div className="grid g-main">
        <Card
          title="Aylık Eğilim"
          subtitle="Onaylanmış ve onay bekleyen beyanlar"
          actions={
            <select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
              <option value="co2e_t">Emisyon (tCO₂e)</option>
              <option value="water_m3">Su çekimi (m³)</option>
              <option value="waste_kg">Atık (kg)</option>
            </select>
          }
        >
          <BarChart data={data.trend.map((t) => ({ label: t.label, value: t[metric] }))} unit={metricUnit} />
        </Card>
        <Card title="Tedarikçi Uyumu" subtitle="Zorunlu belge geçerliliği" flush>
          <table>
            <tbody>
              {data.suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{s.name}</div>
                    <div className="small muted">{s.category}</div>
                  </td>
                  <td style={{ width: 130 }}><ScoreBar value={s.score} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid g-main">
        <Card title="Birim Bazında Risk Görünümü" subtitle="Son 3 dönem yükümlülük takibi" flush>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Birim</th>
                  <th className="num">Geciken</th>
                  <th className="num">Eşik aşımı</th>
                  <th className="num">Eksik kanıt</th>
                  <th className="num">Red</th>
                  <th className="num">Onayda</th>
                  <th style={{ width: 170 }}>Uyum skoru</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {data.units.map((u) => (
                  <tr key={u.unit_id} className="click" onClick={() => nav(`/beyanlar?unit_id=${u.unit_id}`)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.unit_name}</div>
                      <div className="small muted">{u.unit_code} · {u.responsible}</div>
                    </td>
                    <td className="num" style={{ color: u.overdue ? 'var(--red)' : undefined, fontWeight: u.overdue ? 600 : 400 }}>{u.overdue}</td>
                    <td className="num">{u.breaches}</td>
                    <td className="num">{u.missing_evidence}</td>
                    <td className="num">{u.rejected}</td>
                    <td className="num">{u.pending}</td>
                    <td><ScoreBar value={u.score} /></td>
                    <td><RiskBadge risk={u.risk} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title={`Uyarılar (${alerts.length})`}
          flush
          actions={
            <select value={alertFilter} onChange={(e) => setAlertFilter(e.target.value)}>
              <option value="">Tümü</option>
              {Object.entries(ALERT_TYPE).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          }
        >
          {alerts.length === 0 && <Empty>Açık uyarı bulunmuyor.</Empty>}
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {alerts.map((a, i) => {
              const to = a.submissionId ? `/beyanlar/${a.submissionId}` : a.supplierId ? `/tedarikciler?id=${a.supplierId}` : null;
              return (
                <div key={i} className="alert-item">
                  <div className={`sev ${a.severity}`} />
                  <div className="grow">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span className="alert-title">{a.title}</span>
                      <span className="small muted">{ALERT_TYPE[a.type]}</span>
                    </div>
                    <div className="small" style={{ fontWeight: 600, color: 'var(--ink-2)' }}>{a.unit}</div>
                    <div className="alert-msg">{a.message}</div>
                    {to && <Link className="small" to={to}>Kaydı aç →</Link>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
