import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Paperclip, Plus, Search } from 'lucide-react';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import { Card, Empty, Loading, Notice, StatusBadge, fmtDate, fmtDateTime, useAsync, useToast } from '../components/ui';
import type { Submission, Unit } from '../types';

export default function SubmissionsPage({ queue = false }: { queue?: boolean }) {
  const { meta, can, user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const filters = {
    status: queue ? 'SUBMITTED' : sp.get('status') ?? '',
    category: sp.get('category') ?? '',
    unit_id: sp.get('unit_id') ?? '',
    period: sp.get('period') ?? '',
    q: sp.get('q') ?? '',
  };
  const key = JSON.stringify(filters);
  const list = useAsync(() => api.get<Submission[]>(`/submissions${qs(filters)}`), [key]);
  const units = useAsync(() => api.get<Unit[]>('/units'), []);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    setSp(next, { replace: true });
  };

  const periods = Array.from({ length: 12 }, (_, i) => `2026-${String(12 - i).padStart(2, '0')}`);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{queue ? 'Onay Kuyruğu' : 'Beyanlar'}</h1>
          <p>
            {queue
              ? 'Onaycı incelemesi bekleyen beyanlar. Eşik aşımı ve eksik kanıt uyarıları karar öncesi gösterilir.'
              : user?.role === 'DATA_ENTRY'
                ? `${user.unit_name} birimine ait enerji, su ve atık beyanları`
                : 'Tüm birimlerin dönemsel enerji, su ve atık beyanları'}
          </p>
        </div>
        <div className="row">
          <button
            className="btn"
            onClick={() => api.download('/reports/submissions.csv').then(() => toast('CSV dosyası indirildi')).catch((e) => toast(e.message, 'error'))}
          >
            <Download size={15} /> CSV
          </button>
          {can('DATA_ENTRY', 'ADMIN') && !queue && (
            <Link className="btn primary" to="/beyanlar/yeni">
              <Plus size={15} /> Yeni Beyan
            </Link>
          )}
        </div>
      </div>

      <Card flush>
        <div className="filters">
          <div className="row" style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 9, color: 'var(--muted)' }} />
            <input placeholder="Referans no veya birim" style={{ paddingLeft: 28, width: 220 }} defaultValue={filters.q} onKeyDown={(e) => e.key === 'Enter' && set('q', (e.target as HTMLInputElement).value)} />
          </div>
          {!queue && (
            <select value={filters.status} onChange={(e) => set('status', e.target.value)}>
              <option value="">Tüm durumlar</option>
              {meta && Object.entries(meta.statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          <select value={filters.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">Tüm kategoriler</option>
            {meta && Object.entries(meta.categories).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          {user?.role !== 'DATA_ENTRY' && (
            <select value={filters.unit_id} onChange={(e) => set('unit_id', e.target.value)}>
              <option value="">Tüm birimler</option>
              {units.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <select value={filters.period} onChange={(e) => set('period', e.target.value)}>
            <option value="">Tüm dönemler</option>
            {periods.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <span className="grow" />
          <span className="small muted">{list.data?.length ?? 0} kayıt</span>
        </div>

        {list.loading ? (
          <Loading />
        ) : list.error ? (
          <div style={{ padding: 16 }}><Notice kind="error">{list.error}</Notice></div>
        ) : !list.data?.length ? (
          <Empty>{queue ? 'Onay bekleyen beyan bulunmuyor.' : 'Filtrelere uygun beyan bulunamadı.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Referans No</th>
                  <th>Dönem</th>
                  <th>Birim</th>
                  <th>Kategori</th>
                  <th>Durum</th>
                  <th>Kontroller</th>
                  <th className="num">Kanıt</th>
                  <th>Son tarih</th>
                  <th>{queue ? 'Gönderim' : 'Son işlem'}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((s) => (
                  <tr key={s.id} className="click" onClick={() => nav(`/beyanlar/${s.id}`)}>
                    <td><span className="ref">{s.reference_no}</span>{s.revision > 1 && <span className="small muted"> · rev. {s.revision}</span>}</td>
                    <td className="nowrap">{s.period_label}</td>
                    <td>{s.unit_name}</td>
                    <td>{s.category_label}</td>
                    <td><StatusBadge status={s.status} /></td>
                    <td>
                      <div className="row wrap" style={{ gap: 4 }}>
                        {s.breaches.length > 0 && <span className="badge b-amber plain">Eşik aşımı</span>}
                        {s.missing_documents.length > 0 && s.status !== 'APPROVED' && <span className="badge b-red plain">Eksik belge</span>}
                        {s.breaches.length === 0 && (s.missing_documents.length === 0 || s.status === 'APPROVED') && <span className="small muted">—</span>}
                      </div>
                    </td>
                    <td className="num"><span className="row" style={{ justifyContent: 'flex-end', gap: 4 }}><Paperclip size={12} />{s.evidence_count}</span></td>
                    <td className="nowrap">{fmtDate(s.due_date)}</td>
                    <td className="nowrap small muted">{fmtDateTime(queue ? s.submitted_at : s.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
