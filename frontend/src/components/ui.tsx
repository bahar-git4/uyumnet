/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { DocStatus, Risk, Status } from '../types';

// --- Biçimlendiriciler -----------------------------------------------------
const nf = new Intl.NumberFormat('tr-TR');
export const fmtNum = (v: number | null | undefined, digits?: number) =>
  v == null || Number.isNaN(v) ? '—' : digits != null ? v.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : nf.format(v);
export const fmtDate = (v: string | null | undefined) => (v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString('tr-TR') : '—');
export const fmtDateTime = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);
export const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

// --- Veri yükleme kancası --------------------------------------------------
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}

// --- Rozetler --------------------------------------------------------------
const STATUS_CLASS: Record<Status, string> = { DRAFT: 'b-gray', SUBMITTED: 'b-blue', APPROVED: 'b-green', REJECTED: 'b-red' };
const STATUS_LABEL: Record<Status, string> = { DRAFT: 'Taslak', SUBMITTED: 'Onay Bekliyor', APPROVED: 'Onaylandı', REJECTED: 'Reddedildi' };
export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

const RISK_CLASS = { LOW: 'b-green', MEDIUM: 'b-amber', HIGH: 'b-red' };
export function RiskBadge({ risk }: { risk: Risk }) {
  return <span className={`badge ${RISK_CLASS[risk.code]}`}>{risk.label} risk</span>;
}

const DOC_STATUS: Record<DocStatus, [string, string]> = {
  VALID: ['b-green', 'Geçerli'],
  EXPIRING: ['b-amber', 'Süresi yaklaşıyor'],
  EXPIRED: ['b-red', 'Süresi doldu'],
  MISSING: ['b-gray', 'Eksik'],
};
export function DocStatusBadge({ status }: { status: DocStatus }) {
  const [c, l] = DOC_STATUS[status];
  return <span className={`badge ${c}`}>{l}</span>;
}

export const scoreColor = (s: number) => (s >= 85 ? '#1d7348' : s >= 70 ? '#c28a1c' : '#b42318');

export function ScoreBar({ value }: { value: number }) {
  return (
    <div className="row" style={{ gap: 10 }}>
      <div className="bar-track grow">
        <div className="bar-fill" style={{ width: `${value}%`, background: scoreColor(value) }} />
      </div>
      <b className="num" style={{ width: 28 }}>{value}</b>
    </div>
  );
}

export function ScoreRing({ value, label = 'Uyum skoru' }: { value: number; label?: string }) {
  const r = 56;
  const c = 2 * Math.PI * r;
  return (
    <div className="score-ring">
      <svg viewBox="0 0 132 132" width="132" height="132">
        <circle cx="66" cy="66" r={r} fill="none" stroke="#eceff4" strokeWidth="10" />
        <circle
          cx="66" cy="66" r={r} fill="none" stroke={scoreColor(value)} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`} transform="rotate(-90 66 66)"
        />
      </svg>
      <div className="val">
        <div>
          <b>{value}</b>
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

// --- Yapı taşları ----------------------------------------------------------
export function Card({ title, subtitle, actions, children, flush }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      <div className={`card-body${flush ? ' flush' : ''}`}>{children}</div>
    </section>
  );
}

export function Loading({ text = 'Yükleniyor…' }: { text?: string }) {
  return (
    <div className="loading">
      <div className="spinner" /> {text}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  const Icon = kind === 'ok' ? CheckCircle2 : kind === 'error' ? XCircle : kind === 'warn' ? AlertTriangle : Info;
  return (
    <div className={`notice ${kind}`}>
      <Icon size={16} />
      <div>{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Kapat">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// --- Grafik ----------------------------------------------------------------
export function BarChart({ data, unit }: { data: { label: string; value: number }[]; unit: string }) {
  const W = 640;
  const H = 220;
  const pad = { l: 48, r: 10, t: 14, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value)) * 1.12;
  const step = (W - pad.l - pad.r) / Math.max(1, data.length);
  const bw = Math.min(34, step * 0.6);
  const ticks = 4;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Aylık değerler (${unit})`}>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = (max / ticks) * i;
        const y = H - pad.b - ((H - pad.t - pad.b) * i) / ticks;
        return (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#eceff4" />
            <text x={pad.l - 8} y={y + 4} textAnchor="end">{fmtNum(Math.round(v))}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const h = ((H - pad.t - pad.b) * d.value) / max;
        const x = pad.l + step * i + (step - bw) / 2;
        return (
          <g key={d.label}>
            <rect x={x} y={H - pad.b - h} width={bw} height={h} fill={i === data.length - 1 ? '#86c99f' : '#166534'} rx="2">
              <title>{`${d.label}: ${fmtNum(d.value)} ${unit}`}</title>
            </rect>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// --- Bildirim (toast) ------------------------------------------------------
type Toast = { id: number; text: string; kind: 'ok' | 'error' };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'error') => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
            {t.kind === 'error' ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
