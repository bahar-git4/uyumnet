import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Lock, ShieldCheck, ShieldAlert } from 'lucide-react';
import { api, qs } from '../api';
import { ACTION_LABELS, DiffView, roleLabel } from '../components/audit';
import { Card, Empty, Loading, Notice, fmtDateTime, shortHash, useAsync, useToast } from '../components/ui';
import type { AuditEntry } from '../types';

type VerifyResult = { valid: boolean; total: number; headHash?: string; brokenAt?: number; reason?: string; verifiedAt?: string };

export default function AuditLogPage() {
  const toast = useToast();
  const [f, setF] = useState({ q: '', action: '', entity_type: '', from: '', to: '' });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const PAGE = 50;
  const list = useAsync(
    () => api.get<{ total: number; rows: AuditEntry[]; actions: string[] }>(`/audit-logs${qs({ ...f, limit: PAGE, offset: page * PAGE })}`),
    [JSON.stringify(f), page],
  );
  const set = (k: keyof typeof f, v: string) => {
    setPage(0);
    setF({ ...f, [k]: v });
  };

  const runVerify = async () => {
    setVerifying(true);
    try {
      const r = await api.get<VerifyResult>('/audit-logs/verify');
      setVerify(r);
      list.reload();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Denetim İzi</h1>
          <p>Kim, ne zaman, hangi veriyi oluşturdu, değiştirdi, onayladı veya reddetti — yalnızca ekleme yapılabilen, hash zincirli kayıt defteri.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => api.download(`/audit-logs/export.csv${qs(f)}`).then(() => toast('Denetim izi CSV olarak indirildi'))}>
            <Download size={15} /> CSV dışa aktar
          </button>
          <button className="btn primary" onClick={runVerify} disabled={verifying}>
            <ShieldCheck size={15} /> {verifying ? 'Doğrulanıyor…' : 'Zincir bütünlüğünü doğrula'}
          </button>
        </div>
      </div>

      {verify &&
        (verify.valid ? (
          <Notice kind="ok">
            <b>Zincir bütünlüğü doğrulandı.</b> {verify.total.toLocaleString('tr-TR')} kaydın tamamı ardışık SHA-256 özetleriyle tutarlı. Son kayıt özeti:{' '}
            <span className="mono">{verify.headHash}</span>
          </Notice>
        ) : (
          <Notice kind="error">
            <ShieldAlert size={14} /> <b>Zincirde bozulma tespit edildi</b> — kayıt #{verify.brokenAt}: {verify.reason}.
          </Notice>
        ))}

      <Notice kind="info">
        <Lock size={13} style={{ verticalAlign: -2 }} /> Kayıtlar veritabanı düzeyinde tetikleyici ile korunur: <span className="mono">UPDATE</span> ve{' '}
        <span className="mono">DELETE</span> işlemleri reddedilir. Her kayıt bir öncekinin özetini içerdiğinden geçmişe dönük herhangi bir müdahale doğrulamada tespit edilir.
      </Notice>

      <Card flush>
        <div className="filters">
          <input placeholder="Açıklama veya kullanıcı ara" value={f.q} onChange={(e) => set('q', e.target.value)} style={{ width: 230 }} />
          <select value={f.action} onChange={(e) => set('action', e.target.value)}>
            <option value="">Tüm işlemler</option>
            {list.data?.actions.map((a) => <option key={a} value={a}>{ACTION_LABELS[a] ?? a}</option>)}
          </select>
          <select value={f.entity_type} onChange={(e) => set('entity_type', e.target.value)}>
            <option value="">Tüm nesneler</option>
            <option value="submission">Beyan</option>
            <option value="supplier">Tedarikçi</option>
            <option value="user">Kullanıcı</option>
            <option value="unit">Birim</option>
            <option value="report">Rapor</option>
            <option value="audit_log">Denetim izi</option>
          </select>
          <label className="row small muted">Başlangıç <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="row small muted">Bitiş <input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
          <span className="grow" />
          <span className="small muted">{list.data?.total.toLocaleString('tr-TR') ?? 0} kayıt</span>
        </div>
        {list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.rows.length ? (
          <Empty>Kayıt bulunamadı.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Zaman</th>
                  <th>Kullanıcı</th>
                  <th>İşlem</th>
                  <th>Açıklama</th>
                  <th>IP</th>
                  <th>Kayıt özeti</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((r) => (
                  <Fragment key={r.id}>
                    <tr className="click" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="mono muted">{r.id}</td>
                      <td className="nowrap small">{fmtDateTime(r.occurred_at)}</td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>{r.actor_name}</div>
                        <div className="small muted">{roleLabel(r.actor_role)}</div>
                      </td>
                      <td>
                        <span className={`badge plain ${r.action.includes('REJECT') || r.action.includes('FAILED') ? 'b-red' : r.action.includes('APPROVED') ? 'b-green' : 'b-gray'}`}>
                          {ACTION_LABELS[r.action] ?? r.action}
                        </span>
                      </td>
                      <td style={{ maxWidth: 460 }}>
                        {r.summary}
                        {r.entity_type === 'submission' && r.entity_id && (
                          <>
                            {' '}
                            <Link to={`/beyanlar/${r.entity_id}`} onClick={(e) => e.stopPropagation()} className="small">aç</Link>
                          </>
                        )}
                      </td>
                      <td className="mono small muted">{r.ip ?? '—'}</td>
                      <td className="hash" title={r.hash}>{shortHash(r.hash)}</td>
                    </tr>
                    {open === r.id && (
                      <tr key={`${r.id}-d`}>
                        <td colSpan={7} style={{ background: '#fafbfc' }}>
                          <div className="grid g2">
                            <div className="stack-sm">
                              <b className="small">Değişiklikler</b>
                              {Object.keys(r.changes ?? {}).length ? <DiffView changes={r.changes} /> : <span className="small muted">Alan değişikliği yok</span>}
                            </div>
                            <div className="stack-sm small">
                              <div><b>Nesne:</b> {r.entity_type} {r.entity_id ?? ''}</div>
                              <div><b>Tarayıcı:</b> <span className="muted">{r.user_agent ?? '—'}</span></div>
                              <div><b>Önceki özet:</b> <span className="hash">{r.prev_hash}</span></div>
                              <div><b>Kayıt özeti:</b> <span className="hash">{r.hash}</span></div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && list.data.total > PAGE && (
          <div className="filters" style={{ borderTop: '1px solid var(--line-2)', borderBottom: 'none', justifyContent: 'flex-end' }}>
            <span className="small muted">Sayfa {page + 1} / {Math.ceil(list.data.total / PAGE)}</span>
            <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button>
            <button className="btn sm" disabled={(page + 1) * PAGE >= list.data.total} onClick={() => setPage(page + 1)}>Sonraki</button>
          </div>
        )}
      </Card>
    </div>
  );
}
