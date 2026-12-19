import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getRefreshToken, onExpired, refreshSession, setSession } from './api';
import type { Meta, Role, User } from './types';

interface AuthState {
  user: User | null;
  meta: Meta | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    const [me, m] = await Promise.all([api.get<User>('/auth/me'), api.get<Meta>('/meta')]);
    setUser(me);
    setMeta(m);
  }, []);

  useEffect(() => {
    onExpired(() => {
      setSession(null, null);
      setUser(null);
    });
    (async () => {
      try {
        if (getRefreshToken() && (await refreshSession())) await loadProfile();
      } finally {
        setLoading(false);
      }
    })();
  }, [loadProfile]);

  const login = async (email: string, password: string) => {
    const r = await api.post<{ accessToken: string; refreshToken: string; user: User }>('/auth/login', { email, password });
    setSession(r.accessToken, r.refreshToken);
    await loadProfile();
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', { refreshToken: getRefreshToken() });
    } catch {
      /* oturum zaten kapanmış olabilir */
    }
    setSession(null, null);
    setUser(null);
  };

  const can = (...roles: Role[]) => !!user && roles.includes(user.role);

  return <AuthContext.Provider value={{ user, meta, loading, login, logout, can }}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthProvider eksik');
  return ctx;
}
