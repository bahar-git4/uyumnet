import { useState } from 'react';
import { Plus, UserCheck, UserX } from 'lucide-react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Card, Loading, Modal, Notice, fmtDateTime, fmtNum, useAsync, useToast } from '../components/ui';
import type { Category, ManagedUser, Role, Unit } from '../types';

export default function AdminPage() {
  const [tab, setTab] = useState<'users' | 'units'>('users');
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Kurum ve Kullanıcı Yönetimi</h1>
          <p>Rol tabanlı erişim (RBAC), birimler ve beyan yükümlülükleri</p>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Kullanıcılar ve Roller</button>
        <button className={tab === 'units' ? 'active' : ''} onClick={() => setTab('units')}>Birimler ve Yükümlülükler</button>
      </div>
      {tab === 'users' ? <Users /> : <Units />}
    </div>
  );
}

const ROLE_INFO: Record<Role, string> = {
  ADMIN: 'Kullanıcı, birim ve yükümlülük yönetimi; tüm kayıtlara erişim',
  DATA_ENTRY: 'Kendi birimi için beyan oluşturma, kanıt yükleme ve onaya gönderme',
  AUDITOR: 'Tüm beyanlar ve denetim izine salt-okunur erişim, dışa aktarım',
  APPROVER: 'Beyanları onaylama/reddetme, tedarikçi bağlantısı oluşturma',
};

function Users() {
  const { meta, user: me } = useAuth();
  const toast = useToast();
  const users = useAsync(() => api.get<ManagedUser[]>('/users'), []);
  const units = useAsync(() => api.get<Unit[]>('/units'), []);
  const [creating, setCreating] = useState(false);

  const patch = async (u: ManagedUser, body: Partial<ManagedUser>) => {
    try {
      await api.patch(`/users/${u.id}`, body);
      toast('Kullanıcı güncellendi');
      users.reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  if (users.loading || !meta) return <Loading />;
  return (
    <>
      <div className="grid g4">
        {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
          <div className="card kpi" key={r}>
            <div className="kpi-label">{meta.roles[r]}</div>
            <div className="kpi-value">{users.data?.filter((u) => u.role === r).length}</div>
            <div className="kpi-foot">{ROLE_INFO[r]}</div>
          </div>
        ))}
      </div>
      <Card title="Kullanıcılar" flush actions={<button className="btn primary sm" onClick={() => setCreating(true)}><Plus size={14} /> Kullanıcı ekle</button>}>
        <table>
          <thead><tr><th>Ad Soyad</th><th>E-posta</th><th>Rol</th><th>Birim</th><th>Son giriş</th><th>Durum</th><th /></tr></thead>
          <tbody>
            {users.data!.map((u) => (
              <tr key={u.id}>
                <td><div style={{ fontWeight: 600 }}>{u.full_name}</div><div className="small muted">{u.title}</div></td>
                <td className="mono">{u.email}</td>
                <td>
                  <select value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u, { role: e.target.value as Role })} style={{ minHeight: 30, padding: '3px 8px' }}>
                    {Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td>
                  <select value={u.unit_id ?? ''} onChange={(e) => patch(u, { unit_id: e.target.value ? Number(e.target.value) : null })} style={{ minHeight: 30, padding: '3px 8px' }}>
                    <option value="">—</option>
                    {units.data?.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
                  </select>
                </td>
                <td className="small">{fmtDateTime(u.last_login_at)}</td>
                <td><span className={`badge ${u.is_active ? 'b-green' : 'b-gray'}`}>{u.is_active ? 'Aktif' : 'Pasif'}</span></td>
                <td>
                  {u.id !== me?.id && (
                    <button className="btn sm ghost" onClick={() => patch(u, { is_active: !u.is_active })}>
                      {u.is_active ? <><UserX size={14} /> Pasifleştir</> : <><UserCheck size={14} /> Etkinleştir</>}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {creating && <CreateUser units={units.data ?? []} onClose={() => setCreating(false)} onDone={() => { setCreating(false); users.reload(); toast('Kullanıcı oluşturuldu'); }} />}
    </>
  );
}

function CreateUser({ units, onClose, onDone }: { units: Unit[]; onClose: () => void; onDone: () => void }) {
  const { meta } = useAuth();
  const [f, setF] = useState({ full_name: '', email: '', title: '', role: 'DATA_ENTRY' as Role, unit_id: '', password: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const save = async () => {
    setErr(null);
    try {
      await api.post('/users', { ...f, unit_id: f.unit_id ? Number(f.unit_id) : null });
      onDone();
    } catch (e) {
      setErr(e as ApiError);
    }
  };
  return (
    <Modal title="Yeni kullanıcı" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Vazgeç</button><button className="btn primary" onClick={save}>Oluştur</button></>}>
      {err && <Notice kind="error">{err.message}{err.details && <ul>{err.details.map((d) => <li key={d.path}>{d.message}</li>)}</ul>}</Notice>}
      <div className="grid g2">
        <label className="field">Ad Soyad<input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
        <label className="field">Unvan<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field">Kurumsal e-posta<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field">Geçici parola<input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><span className="hint">En az 10 karakter, bir büyük harf ve bir rakam</span></label>
        <label className="field">Rol
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {meta && Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field">Birim
          <select value={f.unit_id} onChange={(e) => setF({ ...f, unit_id: e.target.value })}>
            <option value="">—</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
          </select>
        </label>
      </div>
      <p className="small muted">{ROLE_INFO[f.role]}</p>
    </Modal>
  );
}

function Units() {
  const { meta } = useAuth();
  const toast = useToast();
  const units = useAsync(() => api.get<Unit[]>('/units'), []);
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState({ code: '', name: '', responsible: '', categories: [] as Category[] });
  const [err, setErr] = useState<string | null>(null);

  if (units.loading || !meta) return <Loading />;
  const save = async () => {
    setErr(null);
    try {
      await api.post('/units', f);
      setCreating(false);
      setF({ code: '', name: '', responsible: '', categories: [] });
      units.reload();
      toast('Birim oluşturuldu');
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <>
      <Card title="Birimler" subtitle="Her birim için beyan yükümlülükleri (aylık) ve eşik değerleri" flush actions={<button className="btn primary sm" onClick={() => setCreating(true)}><Plus size={14} /> Birim ekle</button>}>
        <table>
          <thead><tr><th>Kod</th><th>Birim</th><th>Sorumlu</th><th className="num">Kullanıcı</th><th>Yükümlülükler ve eşikler</th></tr></thead>
          <tbody>
            {units.data!.map((u) => (
              <tr key={u.id}>
                <td className="ref">{u.code}</td>
                <td style={{ fontWeight: 600 }}>{u.name}</td>
                <td>{u.responsible}</td>
                <td className="num">{u.user_count}</td>
                <td>
                  <div className="stack-sm">
                    {u.obligations.map((o) => (
                      <div key={o.category} className="small">
                        <span className="badge b-blue plain" style={{ marginRight: 6 }}>{meta.categories[o.category].label}</span>
                        {Object.entries(o.thresholds).map(([k, v]) => {
                          const fd = meta.categories[o.category].fields.find((x) => x.key === k);
                          return <span key={k} className="muted">{fd?.label}: ≤ {fmtNum(v)} {fd?.unit}; </span>;
                        })}
                      </div>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {creating && (
        <Modal title="Yeni birim" onClose={() => setCreating(false)} footer={<><button className="btn" onClick={() => setCreating(false)}>Vazgeç</button><button className="btn primary" onClick={save}>Oluştur</button></>}>
          {err && <Notice kind="error">{err}</Notice>}
          <div className="grid g2">
            <label className="field">Birim kodu<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="Örn. KMP" /></label>
            <label className="field">Sorumlu<input value={f.responsible} onChange={(e) => setF({ ...f, responsible: e.target.value })} /></label>
          </div>
          <label className="field">Birim adı<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <div className="field">
            Beyan yükümlülükleri
            <div className="row" style={{ gap: 16 }}>
              {(Object.keys(meta.categories) as Category[]).map((c) => (
                <label key={c} className="row small" style={{ fontWeight: 400 }}>
                  <input type="checkbox" style={{ minHeight: 0 }} checked={f.categories.includes(c)} onChange={(e) => setF({ ...f, categories: e.target.checked ? [...f.categories, c] : f.categories.filter((x) => x !== c) })} />
                  {meta.categories[c].label}
                </label>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
