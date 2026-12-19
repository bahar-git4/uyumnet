import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Card, Loading, Notice, fmtNum, useAsync, useToast } from '../components/ui';
import type { Category, Submission, Unit } from '../types';

function lastMonth() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function NewSubmission() {
  const { meta, user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const units = useAsync(() => api.get<Unit[]>('/units'), []);
  const [unitId, setUnitId] = useState<number | ''>(user?.unit_id ?? '');
  const [category, setCategory] = useState<Category | ''>('');
  const [period, setPeriod] = useState(lastMonth());
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<{ message: string; existingId?: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const unit = units.data?.find((u) => u.id === unitId);
  const thresholds = unit?.obligations.find((o) => o.category === category)?.thresholds ?? {};
  const fields = category && meta ? meta.categories[category].fields : [];

  const periods = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }), []);

  if (!meta || units.loading) return <Loading />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v.replace(',', '.'))]));
      const s = await api.post<Submission>('/submissions', { unit_id: unitId, category, period, data, notes: notes || null });
      toast(`${s.reference_no} taslak olarak oluşturuldu`);
      nav(`/beyanlar/${s.id}`);
    } catch (err) {
      const ex = err as ApiError & { details?: unknown };
      setError({ message: ex.message, existingId: (ex.details as { id?: number } | undefined)?.id });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      <div className="page-head">
        <div>
          <div className="breadcrumb"><Link to="/beyanlar">Beyanlar</Link> / Yeni beyan</div>
          <h1>Yeni Dönemsel Beyan</h1>
          <p>Taslak kaydedildikten sonra kanıt belgelerini yükleyip beyanı onaya gönderebilirsiniz.</p>
        </div>
      </div>
      {error && (
        <Notice kind="error">
          {error.message} {error.existingId && <Link to={`/beyanlar/${error.existingId}`}>Mevcut beyanı aç →</Link>}
        </Notice>
      )}
      <Card title="1. Beyan Kapsamı">
        <div className="grid g3">
          <label className="field">
            Birim
            <select value={unitId} onChange={(e) => { setUnitId(Number(e.target.value) || ''); setCategory(''); }} disabled={user?.role === 'DATA_ENTRY'} required>
              <option value="">Seçiniz</option>
              {units.data?.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
            </select>
          </label>
          <label className="field">
            Beyan kategorisi
            <select value={category} onChange={(e) => { setCategory(e.target.value as Category); setValues({}); }} required disabled={!unit}>
              <option value="">Seçiniz</option>
              {unit?.obligations.map((o) => <option key={o.category} value={o.category}>{meta.categories[o.category].label}</option>)}
            </select>
            <span className="hint">Yalnızca birimin yükümlü olduğu kategoriler listelenir.</span>
          </label>
          <label className="field">
            Dönem
            <select value={period} onChange={(e) => setPeriod(e.target.value)} required>
              {periods.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <span className="hint">Son bildirim tarihi: dönemi izleyen ayın 15'i</span>
          </label>
        </div>
      </Card>

      {category && (
        <Card title="2. Gösterge Değerleri" subtitle="Fatura veya sayaç tutanağındaki değerleri giriniz. Eşik değerleri birim yükümlülüğünden gelir.">
          <div className="grid g2">
            {fields.map((f) => {
              const limit = thresholds[f.key];
              const v = Number((values[f.key] ?? '').replace(',', '.'));
              const breach = limit != null && v > limit;
              return (
                <label className="field" key={f.key}>
                  {f.label}
                  <div className={`input-unit${breach ? ' breach' : ''}`}>
                    <input inputMode="decimal" value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} placeholder="0" />
                    <span>{f.unit}</span>
                  </div>
                  <span className="hint" style={{ color: breach ? 'var(--amber)' : undefined }}>
                    {limit != null ? `Eşik: ${fmtNum(limit)} ${f.unit}${breach ? ` — eşik %${(((v - limit) / limit) * 100).toFixed(1)} aşılıyor, açıklama ekleyiniz` : ''}` : 'Eşik tanımlı değil'}
                  </span>
                </label>
              );
            })}
          </div>
          <label className="field" style={{ marginTop: 16 }}>
            Açıklama / gerekçe
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Eşik aşımı, olağandışı tüketim veya veri kaynağı hakkında açıklama" />
          </label>
        </Card>
      )}

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Link className="btn" to="/beyanlar">Vazgeç</Link>
        <button className="btn primary" disabled={busy || !category}>{busy ? 'Kaydediliyor…' : 'Taslak Olarak Kaydet'}</button>
      </div>
    </form>
  );
}
