import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Lock } from 'lucide-react';
import { Logo } from '../components/Layout';
import { Card, DocStatusBadge, Loading, Notice, fmtDate, fmtDateTime } from '../components/ui';
import type { DocStatus } from '../types';

interface LinkInfo {
  organization_name: string;
  supplier_name: string;
  supplier_category: string;
  mode: 'VIEW' | 'UPLOAD';
  document_type: string | null;
  note: string | null;
  expires_at: string;
  used_at: string | null;
  score: number;
  documents: { document_type: string; status: DocStatus; valid_until: string | null; version: number | null; uploaded_at: string | null }[];
}

export default function ExternalPortal() {
  const { token } = useParams();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [validUntil, setValidUntil] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ sha256: string; version: number; received_at: string } | null>(null);

  useEffect(() => {
    fetch(`/api/public/links/${token}`)
      .then(async (r) => (r.ok ? setInfo(await r.json()) : setError((await r.json()).error)))
      .catch(() => setError('Sunucuya ulaşılamadı.'));
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('valid_until', validUntil);
    const r = await fetch(`/api/public/links/${token}/upload`, { method: 'POST', body: fd });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) setError(j.error);
    else setReceipt(j);
  };

  return (
    <div className="portal">
      <header className="portal-head">
        <Logo />
        <div>
          <div style={{ fontWeight: 700 }}>UyumNet · Dış Paydaş Doğrulama Portalı</div>
          <div style={{ fontSize: 12, color: '#d3f5df' }}>{info?.organization_name ?? 'Güvenli bağlantı'}</div>
        </div>
        <span className="grow" />
        <span className="row small" style={{ color: '#d3f5df' }}><Lock size={13} /> Şifreli ve kayıt altında bağlantı</span>
      </header>
      <div className="portal-body">
        {error && !info && <Notice kind="error">{error}</Notice>}
        {!info && !error && <Loading />}
        {info && (
          <>
            <div>
              <h1>{info.supplier_name}</h1>
              <p className="muted">
                {info.supplier_category} · Bağlantı geçerliliği: {fmtDateTime(info.expires_at)} ·{' '}
                {info.mode === 'UPLOAD' ? 'Tek seferlik belge yükleme yetkisi' : 'Salt-okunur erişim'}
              </p>
            </div>
            {info.note && <Notice kind="info"><b>Kurumdan not:</b> {info.note}</Notice>}

            {info.mode === 'UPLOAD' && (
              <Card title="Belge yükleme" subtitle={`Talep edilen belge: ${info.document_type}`}>
                {receipt ? (
                  <Notice kind="ok">
                    <b><CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> Belgeniz alındı.</b>
                    <div>Alındı zamanı: {fmtDateTime(receipt.received_at)} · Sürüm v{receipt.version}</div>
                    <div className="mono" style={{ wordBreak: 'break-all' }}>SHA-256: {receipt.sha256}</div>
                    <div className="small" style={{ marginTop: 4 }}>Bu özet değeri, yüklediğiniz dosyanın değiştirilmediğinin kanıtıdır. Bu bağlantı artık kullanılamaz.</div>
                  </Notice>
                ) : info.used_at ? (
                  <Notice kind="warn">Bu tek seferlik bağlantı {fmtDateTime(info.used_at)} tarihinde kullanılmıştır.</Notice>
                ) : (
                  <form className="stack-sm" onSubmit={submit}>
                    {error && <Notice kind="error">{error}</Notice>}
                    <label className="field">
                      Belge dosyası (PDF veya görüntü)
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
                    </label>
                    <label className="field">
                      Belgenin geçerlilik bitiş tarihi
                      <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} required />
                    </label>
                    <label className="row small" style={{ alignItems: 'flex-start' }}>
                      <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} style={{ minHeight: 0, marginTop: 3 }} />
                      Yüklediğim belgenin aslına uygun ve güncel olduğunu, işlemin IP adresi ve zaman damgasıyla kayıt altına alınacağını kabul ediyorum.
                    </label>
                    <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !confirm || !file}>
                      {busy ? 'Yükleniyor…' : 'Belgeyi gönder'}
                    </button>
                  </form>
                )}
              </Card>
            )}

            <Card title="Uyum durumunuz" subtitle={`Kurumun talep ettiği zorunlu belgeler · Uyum skoru ${info.score}/100`} flush>
              <table>
                <thead><tr><th>Belge</th><th>Durum</th><th>Geçerlilik</th><th>Son yükleme</th></tr></thead>
                <tbody>
                  {info.documents.map((d) => (
                    <tr key={d.document_type}>
                      <td>{d.document_type}</td>
                      <td><DocStatusBadge status={d.status} /></td>
                      <td>{fmtDate(d.valid_until)}</td>
                      <td className="small muted">{d.uploaded_at ? `${fmtDate(d.uploaded_at)} · v${d.version}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <p className="small muted">Bu sayfaya yapılan her erişim kurumun denetim izine kaydedilir. Bağlantıyı başkalarıyla paylaşmayınız.</p>
          </>
        )}
      </div>
    </div>
  );
}
