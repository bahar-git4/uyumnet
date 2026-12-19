// API istemcisi: erişim token'ı bellekte, refresh token oturum deposunda tutulur.
// 401 alındığında token bir kez yenilenir ve istek tekrarlanır.

const REFRESH_KEY = 'uyumnet.refresh';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionExpired: () => void = () => {};

export class ApiError extends Error {
  status: number;
  details?: { path: string; message: string }[];
  constructor(status: number, message: string, details?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function setSession(access: string | null, refresh?: string | null) {
  accessToken = access;
  if (refresh !== undefined) {
    if (refresh) sessionStorage.setItem(REFRESH_KEY, refresh);
    else sessionStorage.removeItem(REFRESH_KEY);
  }
}

export function getRefreshToken() {
  return sessionStorage.getItem(REFRESH_KEY);
}

export function onExpired(fn: () => void) {
  onSessionExpired = fn;
}

export async function refreshSession(): Promise<boolean> {
  const rt = getRefreshToken();
  if (!rt) return false;
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt }),
    })
      .then(async (r) => {
        if (!r.ok) {
          setSession(null, null);
          return false;
        }
        const j = await r.json();
        setSession(j.accessToken, j.refreshToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function raw(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 401 && retry && !path.startsWith('/auth/login')) {
    if (await refreshSession()) return raw(path, init, false);
    onSessionExpired();
  }
  if (!res.ok) {
    let body: { error?: string; details?: { path: string; message: string }[] } = {};
    try {
      body = await res.json();
    } catch {
      /* gövde yok */
    }
    throw new ApiError(res.status, body.error ?? `İstek başarısız (${res.status})`, body.details);
  }
  return res;
}

export const api = {
  get: async <T>(path: string) => (await raw(path)).json() as Promise<T>,
  post: async <T>(path: string, body?: unknown) =>
    (await raw(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) })).json() as Promise<T>,
  put: async <T>(path: string, body: unknown) => (await raw(path, { method: 'PUT', body: JSON.stringify(body) })).json() as Promise<T>,
  patch: async <T>(path: string, body: unknown) => (await raw(path, { method: 'PATCH', body: JSON.stringify(body) })).json() as Promise<T>,
  /** Kimlik doğrulamalı dosya indirme */
  download: async (path: string, fallbackName = 'dosya') => {
    const res = await raw(path);
    const cd = res.headers.get('Content-Disposition') ?? '';
    const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/.exec(cd);
    const name = m ? decodeURIComponent(m[1] ?? m[2]) : fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export function qs(params: Record<string, string | number | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
}
