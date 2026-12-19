import type { AuditEntry } from '../types';
import { fmtDateTime, shortHash } from './ui';

export const ACTION_LABELS: Record<string, string> = {
  SYSTEM_INITIALIZED: 'Sistem kurulumu',
  AUTH_LOGIN: 'Giriş',
  AUTH_LOGIN_FAILED: 'Başarısız giriş',
  AUTH_LOGOUT: 'Çıkış',
  SUBMISSION_CREATED: 'Beyan oluşturuldu',
  SUBMISSION_UPDATED: 'Beyan güncellendi',
  SUBMISSION_SUBMITTED: 'Onaya gönderildi',
  SUBMISSION_APPROVED: 'Onaylandı',
  SUBMISSION_REJECTED: 'Reddedildi',
  SUBMISSION_REVISION_OPENED: 'Revizyon açıldı',
  EVIDENCE_UPLOADED: 'Kanıt yüklendi',
  EVIDENCE_DOWNLOADED: 'Kanıt indirildi',
  SUPPLIER_CREATED: 'Tedarikçi eklendi',
  SUPPLIER_LINK_CREATED: 'Dış bağlantı oluşturuldu',
  SUPPLIER_LINK_REVOKED: 'Dış bağlantı iptal edildi',
  SUPPLIER_LINK_ACCESSED: 'Dış bağlantı görüntülendi',
  SUPPLIER_EVIDENCE_UPLOADED: 'Tedarikçi belge yükledi',
  USER_CREATED: 'Kullanıcı oluşturuldu',
  USER_UPDATED: 'Kullanıcı güncellendi',
  USER_ROLE_CHANGED: 'Rol değiştirildi',
  UNIT_CREATED: 'Birim oluşturuldu',
  AUDIT_CHAIN_VERIFIED: 'Zincir doğrulaması',
  EXPORT_AUDIT_CSV: 'Denetim izi dışa aktarıldı',
  EXPORT_SUBMISSIONS_CSV: 'Beyanlar dışa aktarıldı',
  REPORT_GENERATED: 'Rapor oluşturuldu',
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Sistem Yöneticisi',
  DATA_ENTRY: 'Veri Giriş Sorumlusu',
  AUDITOR: 'İç Denetçi',
  APPROVER: 'Onaycı',
  EXTERNAL: 'Dış Paydaş',
};
export const roleLabel = (r: string | null) => (r ? ROLE_LABELS[r] ?? r : 'Sistem');

const fmt = (v: unknown): string => {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

export function DiffView({ changes }: { changes: Record<string, unknown> }) {
  const entries = Object.entries(changes ?? {});
  if (!entries.length) return null;
  return (
    <div className="diff">
      {entries.map(([k, v]) => {
        const c = v as { from?: unknown; to?: unknown };
        const isDiff = c && typeof c === 'object' && ('from' in c || 'to' in c);
        return (
          <div key={k}>
            <b>{k}</b>:{' '}
            {isDiff ? (
              <>
                {c.from !== null && c.from !== undefined && <span className="from">{fmt(c.from)}</span>} {c.from != null && '→ '}
                <span className="to">{fmt(c.to)}</span>
              </>
            ) : (
              fmt(v)
            )}
          </div>
        );
      })}
    </div>
  );
}

const tone = (a: string) => (a.includes('REJECTED') || a.includes('FAILED') ? 'red' : a.includes('APPROVED') ? 'green' : '');

export function AuditTimeline({ items }: { items: AuditEntry[] }) {
  return (
    <ul className="timeline">
      {items.map((e) => (
        <li key={e.id} className={tone(e.action)}>
          <div className="t-time">
            {fmtDateTime(e.occurred_at)} · {e.actor_name} ({roleLabel(e.actor_role)})
          </div>
          <div className="t-sum">{e.summary}</div>
          <div className="t-hash" title={e.hash}>#{e.id} · {shortHash(e.hash)}</div>
        </li>
      ))}
    </ul>
  );
}
