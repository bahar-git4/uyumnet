import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import { AuthProvider, useAuth } from './auth';
import { Loading, ToastProvider } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import DashboardPage from './pages/Dashboard';
import SubmissionsPage from './pages/Submissions';
import SubmissionDetail from './pages/SubmissionDetail';
import NewSubmission from './pages/NewSubmission';
import AuditLogPage from './pages/AuditLog';
import SuppliersPage from './pages/Suppliers';
import ReportsPage from './pages/Reports';
import AdminPage from './pages/Admin';
import ExternalPortal from './pages/ExternalPortal';
import type { Role } from './types';

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, loading, can } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading text="Oturum doğrulanıyor…" />;
  if (!user) return <Navigate to="/giris" replace state={{ from: loc.pathname }} />;
  if (roles && !can(...roles)) {
    return (
      <div className="card" style={{ padding: 32 }}>
        <h2>Erişim yetkiniz bulunmamaktadır</h2>
        <p className="muted" style={{ marginTop: 6 }}>Bu sayfa yalnızca şu rollere açıktır: {roles.join(', ')}.</p>
      </div>
    );
  }
  return <>{children}</>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/giris" element={<Login />} />
            <Route path="/dis/:token" element={<ExternalPortal />} />
            <Route
              element={
                <Protected>
                  <Layout />
                </Protected>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="beyanlar" element={<SubmissionsPage />} />
              <Route path="beyanlar/yeni" element={<Protected roles={['DATA_ENTRY', 'ADMIN']}><NewSubmission /></Protected>} />
              <Route path="beyanlar/:id" element={<SubmissionDetail />} />
              <Route path="onay-kuyrugu" element={<Protected roles={['APPROVER', 'ADMIN', 'AUDITOR']}><SubmissionsPage queue /></Protected>} />
              <Route path="denetim-izi" element={<Protected roles={['ADMIN', 'AUDITOR', 'APPROVER']}><AuditLogPage /></Protected>} />
              <Route path="tedarikciler" element={<SuppliersPage />} />
              <Route path="raporlar" element={<ReportsPage />} />
              <Route path="yonetim" element={<Protected roles={['ADMIN']}><AdminPage /></Protected>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
