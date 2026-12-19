import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Link2, ShieldOff } from 'lucide-react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Card, DocStatusBadge, Loading, Modal, Notice, RiskBadge, ScoreBar, fmtDate, fmtDateTime, shortHash, useAsync, useToast } from '../components/ui';
import type { Supplier } from '../types';

export default function SuppliersPage() {
  const [sp, setSp] = useSearchParams();
  const list = useAsync(() => api.get<Supplier[]>('/suppliers'), []);
  const openId = Number(sp.get('id')) || null;

  if (list.loading) return <Loading />;
  if (list.error) return <Notice kind="error">{list.error}</Notice>;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Tedarikçi Uyumu</h1>
          <p>Zorunlu belge geçerlilikleri, uyum skorları ve dış paydaş doğrulama bağlantıları</p>
        </div>
      </div>
      <Card flush>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tedarikçi</th>
                <th>Kategori</th>
                <th>Zorunlu belgeler</th>
                <th style={{ width: 170 }}>Uyum skoru</th>
                <th>Risk</th>
              </tr>
            </thead>
            <tbody>
              {list.data!.map((s) => (
                <tr key={s.id} className="click" onClick={() => setSp({ id: String(s.id) })}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{s.name}</div>
                    <div className="small muted">VKN {s.tax_number} · {s.contact_name}</div>
                  </td>
                  <td>{s.category}</td>
                  <td>
                    <div className="row wrap" style={{ gap: 4 }}>
                      {s.documents.map((d) => (
                        <span key={d.document_type} title={d.document_type}><DocStatusBadge status={d.status} /></span>
                      ))}
                    </div>
                  </td>
                  <td><ScoreBar value={s.score} /></td>
                  <td><RiskBadge risk={s.risk} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {openId && <SupplierModal id={openId} onClose={() => { setSp({}); list.reload(); }} />}
    </div>
  );
}

function SupplierModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { can, meta } = useAuth();
  const toast = useToast();
  const s = useAsync(() => api.get<Supplier>(`/suppliers/${id}`), [id]);
  const [mode, setMode] = useState<'VIEW' | 'UPLOAD'>('UPLOAD');
  const [docType, setDocType] = useState('');
  const [days, setDays] = useState(7);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<{ url: string; expires_at: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const createLink = async () => {
    setErr(null);
    try {
      const r = await api.post<{ url: string; expires_at: string }>(`/suppliers/${id}/links`, {
        mode,
        document_type: mode === 'UPLOAD' ? docType || s.data?.documents.find((d) => d.status !== 'VALID')?.document_type || s.data?.required_documents[0] : undefined,
        note: note || undefined,
        expires_in_days: days,
      });
      setCreated(r);
      s.reload();
    } catch (e) {
      setErr((e as ApiError).message);
    }
  };

  return (
    <Modal title={s.data?.name ?? 'Tedarikçi'} onClose={onClose} wide>
      {!s.data ? (
        <Loading />
      ) : (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="small muted">{s.data.category} · {s.data.contact_name} · {s.data.contact_email}</div>
            <div className="row"><RiskBadge risk={s.data.risk} /><b>Skor {s.data.score}</b></div>
          </div>
          <div className="card">
            <table>
              <thead>
                <tr><th>Zorunlu belge</th><th>Durum</th><th>Geçerlilik</th><th>Sürüm</th><th>Özet</th></tr>
              </thead>
              <tbody>
                {s.data.documents.map((d) => (
                  <tr key={d.document_type}>
                    <td>{d.document_type}</td>
                    <td><DocStatusBadge status={d.status} /></td>
                    <td>{fmtDate(d.document?.valid_until)}</td>
                    <td>{d.document ? `v${d.document.version}${d.document.uploaded_via === 'SUPPLIER_LINK' ? ' · dış bağlantı' : ''}` : '—'}</td>
                    <td className="hash">{d.document ? shortHash(d.document.sha256) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {can('ADMIN', 'APPROVER') && (
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginBottom: 10 }}><Link2 size={14} style={{ verticalAlign: -2 }} /> Dış paydaş doğrulama bağlantısı oluştur</h3>
              {created ? (
                <div className="stack-sm">
                  <Notice kind="ok">
                    Bağlantı oluşturuldu. Güvenlik gereği bu adres yalnızca bir kez gösterilir; sistemde yalnızca özeti saklanır. Son geçerlilik: {fmtDateTime(created.expires_at)}
                  </Notice>
                  <div className="row">
                    <input readOnly value={created.url} className="grow mono" onFocus={(e) => e.target.select()} />
                    <button className="btn" onClick={() => navigator.clipboard.writeText(created.url).then(() => toast('Bağlantı kopyalandı'))}><Copy size={14} /> Kopyala</button>
                    <a className="btn" href={created.url} target="_blank" rel="noreferrer">Aç</a>
                  </div>
                  <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setCreated(null)}>Yeni bağlantı</button>
                </div>
              ) : (
                <div className="stack-sm">
                  {err && <Notice kind="error">{err}</Notice>}
                  <div className="grid g3">
                    <label className="field">
                      Yetki
                      <select value={mode} onChange={(e) => setMode(e.target.value as 'VIEW' | 'UPLOAD')}>
                        <option value="UPLOAD">Tek seferlik belge yükleme</option>
                        <option value="VIEW">Salt-okunur uyum durumu</option>
                      </select>
                    </label>
                    {mode === 'UPLOAD' && (
                      <label className="field">
                        Talep edilen belge
                        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
                          <option value="">Eksik/süresi dolan ilk belge</option>
                          {(meta?.supplierDocuments ?? []).filter((d) => s.data!.required_documents.includes(d)).map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="field">
                      Geçerlilik süresi
                      <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} gün</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="field">
                    Tedarikçiye not
                    <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. Güncel lisans belgenizi yükleyiniz." />
                  </label>
                  <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={createLink}>Bağlantı oluştur</button>
                </div>
              )}
            </div>
          )}

          {!!s.data.links?.length && (
            <div className="card">
              <div className="card-head"><h3>Bağlantı geçmişi</h3></div>
              <table>
                <thead><tr><th>Oluşturma</th><th>Yetki</th><th>Belge</th><th>Durum</th><th className="num">Erişim</th><th /></tr></thead>
                <tbody>
                  {s.data.links.map((l) => {
                    const expired = new Date(l.expires_at) < new Date();
                    const state = l.revoked_at ? ['b-red', 'İptal edildi'] : l.used_at ? ['b-gray', 'Kullanıldı'] : expired ? ['b-gray', 'Süresi doldu'] : ['b-green', 'Aktif'];
                    return (
                      <tr key={l.id}>
                        <td className="small">{fmtDateTime(l.created_at)}<div className="muted">{l.created_by_name}</div></td>
                        <td>{l.mode === 'UPLOAD' ? 'Yükleme' : 'Görüntüleme'}</td>
                        <td className="small">{l.document_type ?? '—'}</td>
                        <td><span className={`badge ${state[0]}`}>{state[1]}</span></td>
                        <td className="num">{l.access_count}</td>
                        <td>
                          {state[1] === 'Aktif' && can('ADMIN', 'APPROVER') && (
                            <button className="btn sm danger" onClick={() => api.post(`/suppliers/links/${l.id}/revoke`).then(() => { toast('Bağlantı iptal edildi'); s.reload(); })}>
                              <ShieldOff size={13} /> İptal
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
