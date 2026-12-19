import { useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { api } from '../api';
import { Card, Loading, Notice, fmtDate, fmtDateTime, fmtNum, useToast } from '../components/ui';
import { useAuth } from '../auth';
import type { Dashboard } from '../types';

interface Summary {
  organization: { name: string; sector: string; city: string; tax_number: string };
  prepared_by: string;
  prepared_role: string;
  dashboard: Dashboard;
  chain: { valid: boolean; total: number; headHash?: string; brokenAt?: number };
  recentDecisions: {
    decision: string; reason_label: string | null; comment: string | null; decided_at: string;
    reference_no: string; category_label: string; period: string; unit_name: string; decided_by_name: string;
  }[];
  emissionFactors: Record<string, number>;
}

export default function ReportsPage() {
  const toast = useToast();
  const { can } = useAuth();
  const [report, setReport] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await api.get<Summary>('/reports/summary'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-head no-print">
        <div>
          <h1>Raporlar</h1>
          <p>Yönetim kuruluna ve denetçilere sunulabilecek özet rapor ile ham veri dışa aktarımları</p>
        </div>
      </div>

      <div className="grid g3 no-print">
        <Card title="Yönetici Uyum Özet Raporu" subtitle="A4, imzaya hazır — PDF olarak kaydedilebilir">
          <button className="btn primary" onClick={generate} disabled={loading}><FileText size={15} /> {loading ? 'Hazırlanıyor…' : 'Raporu oluştur'}</button>
        </Card>
        <Card title="Beyan Veri Seti (CSV)" subtitle="Tüm beyanlar, göstergeler, emisyon ve kontrol sonuçları">
          <button className="btn" onClick={() => api.download('/reports/submissions.csv').then(() => toast('CSV indirildi'))}><Download size={15} /> CSV indir</button>
        </Card>
        {can('ADMIN', 'AUDITOR', 'APPROVER') && (
          <Card title="Denetim İzi (CSV)" subtitle="Hash değerleriyle birlikte tüm kayıtlar">
            <button className="btn" onClick={() => api.download('/audit-logs/export.csv').then(() => toast('CSV indirildi'))}><Download size={15} /> CSV indir</button>
          </Card>
        )}
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {loading && <Loading text="Rapor hazırlanıyor…" />}
      {report && (
        <>
          <div className="row no-print" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Yazdır / PDF olarak kaydet</button>
          </div>
          <ReportDocument r={report} />
        </>
      )}
    </div>
  );
}

function ReportDocument({ r }: { r: Summary }) {
  const d = r.dashboard;
  const docNo = `UYN-RPR-${new Date(d.generated_at).toISOString().slice(0, 10).replace(/-/g, '')}`;
  return (
    <article className="report">
      <div className="report-head">
        <div>
          <div className="small muted" style={{ textTransform: 'uppercase', letterSpacing: '.08em' }}>Sürdürülebilirlik ve Uyum Yönetimi</div>
          <h1 style={{ marginTop: 4 }}>Yönetici Uyum Özet Raporu</h1>
          <div style={{ marginTop: 6 }}>{r.organization.name}</div>
          <div className="small muted">{r.organization.sector} · {r.organization.city} · VKN {r.organization.tax_number}</div>
        </div>
        <div className="small" style={{ textAlign: 'right' }}>
          <div><b>Belge No:</b> {docNo}</div>
          <div><b>Düzenlenme:</b> {fmtDateTime(d.generated_at)}</div>
          <div><b>Değerlendirme dönemi:</b> {d.periods.map((p) => p.label).reverse().join(' – ')}</div>
          <div><b>Hazırlayan:</b> {r.prepared_by} ({r.prepared_role})</div>
        </div>
      </div>

      <h2>1. Genel Değerlendirme</h2>
      <table>
        <tbody>
          <tr><td>Kurumsal uyum skoru</td><td className="num"><b>{d.scores.overall} / 100</b></td><td>Risk düzeyi</td><td><b>{d.scores.risk.label}</b></td></tr>
          <tr><td>Birim beyan uyumu</td><td className="num">{d.scores.internal} / 100</td><td>Tedarikçi belge uyumu</td><td>{d.scores.supplier} / 100</td></tr>
          <tr><td>2026 beyan sayısı</td><td className="num">{d.kpis.total}</td><td>Onaylanan</td><td>{d.kpis.approved}</td></tr>
          <tr><td>Onay bekleyen</td><td className="num">{d.kpis.pending}</td><td>Geciken yükümlülük</td><td>{d.kpis.overdue}</td></tr>
          <tr><td>Eşik aşımı (son 3 dönem)</td><td className="num">{d.kpis.breaches}</td><td>Reddedilen (2026)</td><td>{d.kpis.rejected}</td></tr>
        </tbody>
      </table>

      <h2>2. Çevresel Göstergeler (Yılbaşından Bugüne)</h2>
      <table>
        <thead><tr><th>Ay</th><th className="num">Emisyon (tCO₂e)</th><th className="num">Su çekimi (m³)</th><th className="num">Atık (kg)</th></tr></thead>
        <tbody>
          {d.trend.map((t) => (
            <tr key={t.period}><td>{t.period}</td><td className="num">{fmtNum(t.co2e_t, 1)}</td><td className="num">{fmtNum(t.water_m3)}</td><td className="num">{fmtNum(t.waste_kg)}</td></tr>
          ))}
          <tr style={{ fontWeight: 700 }}><td>Toplam</td><td className="num">{fmtNum(d.kpis.co2e_ytd, 1)}</td><td className="num">{fmtNum(d.kpis.water_ytd)}</td><td className="num">{fmtNum(d.kpis.waste_ytd)}</td></tr>
        </tbody>
      </table>
      <p className="small muted" style={{ marginTop: 6 }}>
        Emisyon katsayıları (kg CO₂e/birim): elektrik {r.emissionFactors.electricity_kwh}/kWh, doğal gaz {r.emissionFactors.natural_gas_m3}/Sm³, motorin {r.emissionFactors.diesel_l}/L. Onay bekleyen beyanlar dahildir.
      </p>

      <h2>3. Birim Bazında Uyum Durumu</h2>
      <table>
        <thead><tr><th>Birim</th><th className="num">Geciken</th><th className="num">Eşik aşımı</th><th className="num">Eksik kanıt</th><th className="num">Red</th><th className="num">Skor</th><th>Risk</th></tr></thead>
        <tbody>
          {d.units.map((u) => (
            <tr key={u.unit_id}><td>{u.unit_code} — {u.unit_name}</td><td className="num">{u.overdue}</td><td className="num">{u.breaches}</td><td className="num">{u.missing_evidence}</td><td className="num">{u.rejected}</td><td className="num"><b>{u.score}</b></td><td>{u.risk.label}</td></tr>
          ))}
        </tbody>
      </table>

      <h2>4. Açık Bulgular ve Uyarılar</h2>
      <table>
        <thead><tr><th>Önem</th><th>Birim / Tedarikçi</th><th>Bulgu</th></tr></thead>
        <tbody>
          {d.alerts.map((a, i) => (
            <tr key={i}>
              <td className="nowrap">{{ critical: 'Kritik', high: 'Yüksek', medium: 'Orta', low: 'Düşük' }[a.severity]}</td>
              <td>{a.unit}</td>
              <td><b>{a.title}.</b> {a.message}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>5. Tedarikçi Uyumu</h2>
      <table>
        <thead><tr><th>Tedarikçi</th><th>Kategori</th><th className="num">Skor</th><th>Risk</th></tr></thead>
        <tbody>
          {d.suppliers.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.category}</td><td className="num">{s.score}</td><td>{s.risk.label}</td></tr>)}
        </tbody>
      </table>

      <h2>6. Son Onay Kararları</h2>
      <table>
        <thead><tr><th>Tarih</th><th>Referans</th><th>Birim</th><th>Karar</th><th>Karar veren</th></tr></thead>
        <tbody>
          {r.recentDecisions.map((x, i) => (
            <tr key={i}>
              <td className="nowrap">{fmtDate(x.decided_at)}</td>
              <td className="mono">{x.reference_no}</td>
              <td>{x.unit_name}</td>
              <td>{x.decision === 'APPROVED' ? 'Onay' : `Red — ${x.reason_label}`}</td>
              <td>{x.decided_by_name}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>7. Kayıt Bütünlüğü Beyanı</h2>
      <p className="small" style={{ lineHeight: 1.7 }}>
        Bu rapor, UyumNet denetim izinde yer alan {r.chain.total.toLocaleString('tr-TR')} kaydın hash zinciri doğrulaması{' '}
        <b>{r.chain.valid ? 'başarıyla tamamlandıktan' : 'BAŞARISIZ olduktan'}</b> sonra üretilmiştir.
        {r.chain.headHash && <> Rapor anındaki zincir başı özeti: <span className="mono" style={{ wordBreak: 'break-all' }}>{r.chain.headHash}</span>.</>} Kanıt belgeleri SHA-256 özetleriyle
        saklanmakta olup her biri sistem üzerinden bağımsız olarak doğrulanabilir.
      </p>

      <div className="row avoid-break" style={{ justifyContent: 'space-between', marginTop: 24 }}>
        <div className="sign-box">Hazırlayan<br /><b>{r.prepared_by}</b><br />{r.prepared_role}</div>
        <div className="sign-box">Kontrol Eden<br /><br />İç Denetim</div>
        <div className="sign-box">Onaylayan<br /><br />Bölge Müdürü</div>
      </div>
    </article>
  );
}
