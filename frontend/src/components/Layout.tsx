import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, ClipboardCheck, FileSpreadsheet, FileText, LayoutDashboard, LogOut, ScrollText, Settings, Truck } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api';
import { useAsync } from './ui';
import type { Role } from '../types';

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="uyn-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0d4a2b" />
          <stop offset="1" stopColor="#3cbf72" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="6" fill="url(#uyn-logo-g)" />
      <path d="M16 5l9 3.5v6.8c0 5.6-3.8 9.9-9 11.7-5.2-1.8-9-6.1-9-11.7V8.5L16 5z" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M11.5 16.2l3.2 3.2 6-6.4" fill="none" stroke="#d9f99d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV: { to: string; label: string; icon: typeof LayoutDashboard; roles?: Role[]; section?: string }[] = [
  { to: '/', label: 'Gösterge Paneli', icon: LayoutDashboard, section: 'Genel' },
  { to: '/beyanlar', label: 'Beyanlar', icon: FileText, section: 'Beyan ve Kanıt' },
  { to: '/onay-kuyrugu', label: 'Onay Kuyruğu', icon: ClipboardCheck, roles: ['APPROVER', 'ADMIN', 'AUDITOR'] },
  { to: '/tedarikciler', label: 'Tedarikçi Uyumu', icon: Truck },
  { to: '/denetim-izi', label: 'Denetim İzi', icon: ScrollText, roles: ['ADMIN', 'AUDITOR', 'APPROVER'], section: 'Denetim ve Raporlama' },
  { to: '/raporlar', label: 'Raporlar', icon: FileSpreadsheet },
  { to: '/yonetim', label: 'Kurum ve Kullanıcılar', icon: Settings, roles: ['ADMIN'], section: 'Yönetim' },
];

export default function Layout() {
  const { user, logout, can } = useAuth();
  const navigate = useNavigate();
  const pending = useAsync(() => api.get<{ id: number }[]>('/submissions?status=SUBMITTED'), []);
  if (!user) return null;
  const initials = user.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('');

  let lastSection = '';
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <div>
            <div className="brand-name">UyumNet</div>
            <div className="brand-sub">Uygunluk ve İzlenebilirlik</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.filter((n) => !n.roles || can(...n.roles)).map((n) => {
            const showSection = n.section && n.section !== lastSection;
            if (n.section) lastSection = n.section;
            return (
              <div key={n.to}>
                {showSection && <div className="nav-section">{n.section}</div>}
                <NavLink to={n.to} end={n.to === '/'}>
                  <n.icon size={16} />
                  {n.label}
                  {n.to === '/onay-kuyrugu' && !!pending.data?.length && <span className="count">{pending.data.length}</span>}
                </NavLink>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="row" style={{ gap: 6 }}>
            <BarChart3 size={13} /> Sürüm 1.0 · MVP
          </div>
          <div style={{ marginTop: 4 }}>Gösterim verileri kurgusaldır.</div>
        </div>
      </aside>
      <div>
        <header className="topbar">
          <div className="grow">
            <div className="org-name">{user.organization_name}</div>
            <div className="org-sub">Sürdürülebilirlik ve Uyum Yönetim Portalı</div>
          </div>
          <div className="user-chip">
            <div className="avatar">{initials}</div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{user.full_name}</div>
              <div className="small muted">
                {user.role_label}
                {user.unit_name ? ` · ${user.unit_name}` : ''}
              </div>
            </div>
            <button
              className="icon-btn"
              title="Oturumu kapat"
              onClick={async () => {
                await logout();
                navigate('/giris');
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <main className="content">
          <Outlet context={{ reloadPending: pending.reload }} />
        </main>
      </div>
    </div>
  );
}
