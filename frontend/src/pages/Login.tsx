import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FileCheck2, Fingerprint, Link2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { Logo } from '../components/Layout';
import { Notice } from '../components/ui';

const DEMO = [
  { email: 'veri.atik@uyumnet.demo', role: 'Veri Giriş Sorumlusu', who: 'Atık Yönetim Merkezi' },
  { email: 'veri.aritma@uyumnet.demo', role: 'Veri Giriş Sorumlusu', who: 'Atıksu Arıtma Tesisi' },
  { email: 'onayci@uyumnet.demo', role: 'Onaycı', who: 'Çevre ve Sürdürülebilirlik Müdürü' },
  { email: 'denetci@uyumnet.demo', role: 'İç Denetçi', who: 'İç Denetim Birimi' },
  { email: 'yonetici@uyumnet.demo', role: 'Sistem Yöneticisi', who: 'Bilgi İşlem' },
];
const DEMO_PASSWORD = 'Demo2026!';

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={loc.state?.from ?? '/'} replace />;

  const submit = async (e?: FormEvent, override?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(override?.email ?? email, override?.password ?? password);
      nav(loc.state?.from ?? '/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <aside className="login-aside">
        <div>
          <div className="row" style={{ gap: 12 }}>
            <Logo size={38} />
            <div>
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 20 }}>UyumNet</div>
              <div style={{ fontSize: 12, color: '#d3f5df' }}>Kurumsal Sürdürülebilirlik, Uygunluk ve İzlenebilirlik Platformu</div>
            </div>
          </div>
          <h1>Enerji, su, atık ve tedarikçi uygunluk beyanlarını tek bir denetlenebilir kayıtta toplayın.</h1>
          <p style={{ maxWidth: 520, lineHeight: 1.7 }}>
            Belediyeler, organize sanayi bölgeleri, üniversiteler ve üretim tesisleri için tasarlanmış; beyan, kanıt, onay ve denetim
            süreçlerini e-posta ve tablo karmaşasından çıkaran kurumsal portal.
          </p>
          <ul style={{ listStyle: 'none', padding: 0, marginTop: 28 }}>
            <li className="row"><FileCheck2 size={17} color="#d9f99d" /> Taslak → Onay → Karar iş akışı ve görevler ayrılığı</li>
            <li className="row"><Fingerprint size={17} color="#d9f99d" /> SHA-256 özetli, sürümlü kanıt belgeleri</li>
            <li className="row"><ShieldCheck size={17} color="#d9f99d" /> Hash zincirli, değiştirilemez denetim izi</li>
            <li className="row"><Link2 size={17} color="#d9f99d" /> Tedarikçiler için tek seferlik güvenli bağlantılar</li>
          </ul>
        </div>
        <div style={{ fontSize: 12, color: '#c2ecd1' }}>© 2026 UyumNet · Gösterim ortamı — tüm kurum ve kişi verileri kurgusaldır.</div>
      </aside>

      <main className="login-main">
        <form className="login-box" onSubmit={submit}>
          <div>
            <h1>Kurum Girişi</h1>
            <p className="muted" style={{ marginTop: 4 }}>Kurumsal e-posta adresiniz ve parolanızla giriş yapın.</p>
          </div>
          {error && <Notice kind="error">{error}</Notice>}
          <label className="field">
            E-posta adresi
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label className="field">
            Parola
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="btn primary" style={{ height: 40 }} disabled={busy}>
            {busy ? 'Doğrulanıyor…' : 'Giriş Yap'}
          </button>

          <div style={{ marginTop: 12 }}>
            <div className="small muted" style={{ marginBottom: 6, fontWeight: 600 }}>
              GÖSTERİM HESAPLARI <span style={{ fontWeight: 400 }}>· tek tıkla giriş</span>
            </div>
            <div className="demo-accounts">
              {DEMO.map((d) => (
                <button type="button" key={d.email} disabled={busy} onClick={() => submit(undefined, { email: d.email, password: DEMO_PASSWORD })}>
                  <span>
                    <b>{d.role}</b>
                    <span className="muted"> · {d.who}</span>
                  </span>
                  <span className="mono muted">{d.email}</span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
