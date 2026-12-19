import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { CheckCircle2, Download, FileUp, RotateCcw, Save, Send, ShieldCheck, XCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { AuditTimeline } from '../components/audit';
import { Card, Loading, Modal, Notice, StatusBadge, fmtBytes, fmtDate, fmtDateTime, fmtNum, shortHash, useAsync, useToast } from '../components/ui';
import type { AuditEntry, Submission } from '../types';

const METRIC_LABELS: Record<string, [string, string]> = {
  co2e_t: ['Hesaplanan emisyon', 'tCO₂e'],
  renewable_share: ['Yenilenebilir payı', '%'],
  total_withdrawal_m3: ['Toplam su çekimi', 'm³'],
  reuse_share: ['Geri kazanım oranı', '%'],
  total_kg: ['Toplam atık', 'kg'],
  recycling_rate: ['Geri dönüşüm oranı', '%'],
};

function Stepper({ s }: { s: Submission }) {
  const rejected = s.status === 'REJECTED';
  const idx = { DRAFT: 0, SUBMITTED: 1, APPROVED: 2, REJECTED: 2 }[s.status];
  const steps = ['Taslak', 'Onay incelemesi', rejected ? 'Reddedildi' : 'Onaylandı'];
  return (
    <div className="stepper">
      {steps.map((label, i) => (
        <div key={label} className="row" style={{ gap: 0 }}>
          {i > 0 && <div className={`step-line${i <= idx ? ' done' : ''}`} />}
          <div className={`step ${i < idx || (i === idx && s.status === 'APPROVED') ? 'done' : i === idx ? (rejected ? 'rejected' : 'current') : ''}`}>
            <div className="dot">{i === 2 && rejected ? '✕' : i < idx || s.status === 'APPROVED' ? '✓' : i + 1}</div>
            {label}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function SubmissionDetail() {
  const { id } = useParams();
  const { meta, user, can } = useAuth();
  const toast = useToast();
  const { reloadPending } = useOutletContext<{ reloadPending: () => void }>();
  const sub = useAsync(() => api.get<Submission>(`/submissions/${id}`), [id]);
  const history = useAsync(() => api.get<AuditEntry[]>(`/audit-logs/entity/submission/${id}`), [id]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [modal, setModal] = useState<'approve' | 'reject' | null>(null);
  const [docType, setDocType] = useState('');
  const [verify, setVerify] = useState<Record<number, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const s = sub.data;
  useEffect(() => {
    if (!s) return;
    setValues(Object.fromEntries(Object.entries(s.data).map(([k, v]) => [k, String(v)])));
    setNotes(s.notes ?? '');
    setDocType(s.missing_documents[0] ?? meta?.categories[s.category].requiredDocuments[0] ?? '');
  }, [s, meta]);

  if (sub.loading && !s) return <Loading />;
  if (sub.error || !s || !meta) return <Notice kind="error">{sub.error}</Notice>;

  const def = meta.categories[s.category];
  const isOwnUnit = user?.role === 'ADMIN' || (user?.role === 'DATA_ENTRY' && user.unit_id === s.unit_id);
  const editable = s.status === 'DRAFT' && can('DATA_ENTRY', 'ADMIN') && isOwnUnit;
  const canDecide = s.status === 'SUBMITTED' && can('APPROVER');
  const selfPrepared = s.created_by === user?.id || s.submitted_by === user?.id;
  const dirty = editable && (notes !== (s.notes ?? '') || def.fields.some((f) => String(s.data[f.key] ?? '') !== (values[f.key] ?? '')));

  const refresh = (next?: Submission) => {
    if (next) sub.setData(next);
    else sub.reload();
    history.reload();
    reloadPending();
  };

  const run = async (fn: () => Promise<Submission>, okMsg: string) => {
    setBusy(true);
    setErr(null);
    try {
      const next = await fn();
      refresh(next);
      toast(okMsg);
      return true;
    } catch (e) {
      setErr(e as ApiError);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const payload = () => ({
    data: Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(String(v).replace(',', '.'))])),
    notes: notes || null,
  });

  const save = () => run(() => api.put<Submission>(`/submissions/${s.id}`, payload()), 'Taslak kaydedildi');
  const submit = async () => {
    if (dirty) {
      const ok = await run(() => api.put<Submission>(`/submissions/${s.id}`, payload()), 'Taslak kaydedildi');
      if (!ok) return;
    }
    await run(() => api.post<Submission>(`/submissions/${s.id}/submit`), 'Beyan onaya gönderildi');
  };

  const uploadFile = async (file: File) => {
    const fd = new FormData();
    fd.append('document_type', docType);
    fd.append('file', file);
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ sha256: string; submission: Submission }>(`/submissions/${s.id}/evidence`, fd);
      refresh(r.submission);
      toast(`Belge yüklendi · SHA-256 ${r.sha256.slice(0, 12)}…`);
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const verifyFile = async (eid: number) => {
    const r = await api.get<{ intact: boolean }>(`/evidence/${eid}/verify`);
    setVerify((v) => ({ ...v, [eid]: r.intact }));
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <div className="breadcrumb"><Link to="/beyanlar">Beyanlar</Link> / {s.reference_no}</div>
          <div className="row" style={{ gap: 12 }}>
            <h1>{def.label} Beyanı — {s.period_label}</h1>
            <StatusBadge status={s.status} />
          </div>
          <p>
            <span className="ref">{s.reference_no}</span> · {s.unit_name} · Revizyon {s.revision} · Son bildirim tarihi {fmtDate(s.due_date)}
          </p>
        </div>
        <Stepper s={s} />
      </div>

      {err && (
        <Notice kind="error">
          {err.message}
          {err.details && <ul>{err.details.map((d) => <li key={d.path}>{d.message}</li>)}</ul>}
        </Notice>
      )}

      {s.status === 'REJECTED' && s.approvals?.[0] && (
        <Notice kind="error">
          <b>Beyan reddedildi — {meta.rejectionReasons[s.approvals[0].reason_code ?? ''] ?? ''}</b>
          <div>{s.approvals[0].comment}</div>
          <div className="small" style={{ marginTop: 4 }}>{s.approvals[0].decided_by_name} · {fmtDateTime(s.approvals[0].decided_at)}</div>
        </Notice>
      )}

      {(s.breaches.length > 0 || (s.missing_documents.length > 0 && s.status !== 'APPROVED')) && (
        <Notice kind="warn">
          <b>Kontrol uyarıları</b>
          <ul>
            {s.breaches.map((b) => (
              <li key={b.field}>
                {b.label}: {fmtNum(b.value)} {b.unit} — eşik {fmtNum(b.limit)} {b.unit} (%{b.exceedPct} aşım){!s.notes && ', gerekçe girilmemiş'}
              </li>
            ))}
            {s.status !== 'APPROVED' && s.missing_documents.map((d) => <li key={d}>Zorunlu kanıt belgesi eksik: {d}</li>)}
          </ul>
        </Notice>
      )}

      <div className="grid g-main">
        <div className="stack">
          <Card
            title="Gösterge Değerleri"
            subtitle={editable ? 'Taslak düzenlenebilir; her değişiklik denetim izine yazılır.' : 'Beyan kilitli — değişiklik için revizyon gereklidir.'}
          >
            <div className="grid g2">
              {def.fields.map((f) => {
                const limit = s.thresholds?.[f.key];
                const v = Number(String(values[f.key] ?? '').replace(',', '.'));
                const breach = limit != null && v > limit;
                return (
                  <label className="field" key={f.key}>
                    {f.label}
                    <div className={`input-unit${breach ? ' breach' : ''}`}>
                      <input inputMode="decimal" value={values[f.key] ?? ''} disabled={!editable} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                      <span>{f.unit}</span>
                    </div>
                    <span className="hint">{limit != null ? `Eşik: ${fmtNum(limit)} ${f.unit}` : 'Eşik tanımlı değil'}</span>
                  </label>
                );
              })}
            </div>
            <label className="field" style={{ marginTop: 14 }}>
              Açıklama / gerekçe
              <textarea value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} placeholder={editable ? 'Eşik aşımı veya olağandışı değerler için gerekçe' : '—'} />
            </label>
            <div className="grid g3" style={{ marginTop: 16 }}>
              {Object.entries(s.metrics).map(([k, v]) => (
                <div key={k} className="card kpi" style={{ boxShadow: 'none', background: '#fafbfc' }}>
                  <div className="kpi-label">{METRIC_LABELS[k]?.[0] ?? k}</div>
                  <div className="kpi-value" style={{ fontSize: 22 }}>{fmtNum(v)}<small>{METRIC_LABELS[k]?.[1]}</small></div>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title={`Kanıt Belgeleri (${s.evidence?.length ?? 0})`}
            subtitle="Her dosya SHA-256 özetiyle saklanır; aynı belge türüne yapılan yeni yükleme yeni sürüm oluşturur."
            flush
          >
            {editable && (
              <div className="filters">
                <select value={docType} onChange={(e) => setDocType(e.target.value)}>
                  {[...def.requiredDocuments, meta.otherDocument].map((d) => (
                    <option key={d} value={d}>{d}{def.requiredDocuments.includes(d) ? ' (zorunlu)' : ''}</option>
                  ))}
                </select>
                <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.xls" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0])} />
                <button className="btn sm primary" disabled={busy} onClick={() => fileRef.current?.click()}>
                  <FileUp size={14} /> Dosya seç ve yükle
                </button>
                <span className="small muted">PDF, PNG, JPG, CSV, XLSX · en fazla 15 MB</span>
              </div>
            )}
            {!s.evidence?.length && <div className="empty">Henüz kanıt belgesi yüklenmedi.</div>}
            {s.evidence?.map((e) => (
              <div className="file-row" key={e.id}>
                <div className="file-ico">{e.mime_type?.includes('pdf') ? 'PDF' : e.original_name.split('.').pop()?.toUpperCase()}</div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <b style={{ fontSize: 13 }}>{e.document_type}</b>
                    <span className="badge b-blue plain">v{e.version}</span>
                  </div>
                  <div className="small muted">
                    {e.original_name} · {fmtBytes(e.size_bytes)} · {e.uploaded_by_name} · {fmtDateTime(e.created_at)}
                  </div>
                  <div className="hash" title={e.sha256}>SHA-256: {e.sha256}</div>
                </div>
                <div className="row">
                  {verify[e.id] !== undefined ? (
                    <span className={`badge ${verify[e.id] ? 'b-green' : 'b-red'}`}>{verify[e.id] ? 'Bütünlük doğrulandı' : 'Özet uyuşmuyor'}</span>
                  ) : (
                    <button className="btn sm ghost" onClick={() => verifyFile(e.id)} title="Saklanan dosyanın özetini yeniden hesapla">
                      <ShieldCheck size={14} /> Doğrula
                    </button>
                  )}
                  <button className="btn sm" onClick={() => api.download(`/evidence/${e.id}/download`, e.original_name).then(history.reload)}>
                    <Download size={14} />
                  </button>
                </div>
              </div>
            ))}
          </Card>
        </div>

        <div className="stack">
          <Card title="İşlemler">
            <div className="stack-sm">
              {editable && (
                <>
                  <button className="btn" disabled={busy || !dirty} onClick={save}><Save size={15} /> Taslağı kaydet</button>
                  <button className="btn primary" disabled={busy} onClick={submit}><Send size={15} /> Onaya gönder</button>
                  <span className="small muted">Onaya gönderim için tüm alanlar dolu ve en az bir kanıt belgesi yüklenmiş olmalıdır.</span>
                </>
              )}
              {s.status === 'REJECTED' && can('DATA_ENTRY', 'ADMIN') && isOwnUnit && (
                <button className="btn primary" disabled={busy} onClick={() => run(() => api.post<Submission>(`/submissions/${s.id}/revise`), 'Revizyon açıldı')}>
                  <RotateCcw size={15} /> Revizyon aç ve düzelt
                </button>
              )}
              {canDecide && (
                <>
                  {selfPrepared && <Notice kind="warn">Görevler ayrılığı: kendi hazırladığınız beyan için karar veremezsiniz.</Notice>}
                  <button className="btn success" disabled={busy || selfPrepared} onClick={() => setModal('approve')}><CheckCircle2 size={15} /> Onayla</button>
                  <button className="btn danger" disabled={busy || selfPrepared} onClick={() => setModal('reject')}><XCircle size={15} /> Reddet</button>
                </>
              )}
              {!editable && !canDecide && s.status !== 'REJECTED' && (
                <span className="small muted">
                  {s.status === 'APPROVED' ? 'Beyan onaylanmış ve kilitlenmiştir.' : s.status === 'SUBMITTED' ? 'Beyan onaycı incelemesindedir.' : 'Bu beyan üzerinde işlem yetkiniz bulunmuyor.'}
                </span>
              )}
            </div>
          </Card>

          <Card title="Beyan Bilgileri">
            <dl className="dl">
              <dt>Referans no</dt><dd className="ref">{s.reference_no}</dd>
              <dt>Birim</dt><dd>{s.unit_code} — {s.unit_name}</dd>
              <dt>Kategori</dt><dd>{def.label}</dd>
              <dt>Dönem</dt><dd>{s.period_label}</dd>
              <dt>Hazırlayan</dt><dd>{s.created_by_name}</dd>
              <dt>Gönderen</dt><dd>{s.submitted_by_name ?? '—'}</dd>
              <dt>Gönderim</dt><dd>{fmtDateTime(s.submitted_at)}</dd>
              <dt>Karar</dt><dd>{fmtDateTime(s.decided_at)}</dd>
            </dl>
          </Card>

          {!!s.approvals?.length && (
            <Card title="Onay Kararları" flush>
              {s.approvals.map((a) => (
                <div key={a.id} className="alert-item">
                  <div className={`sev ${a.decision === 'APPROVED' ? 'low' : 'critical'}`} style={{ background: a.decision === 'APPROVED' ? 'var(--green)' : undefined }} />
                  <div>
                    <div className="alert-title">{a.decision === 'APPROVED' ? 'Onaylandı' : `Reddedildi — ${meta.rejectionReasons[a.reason_code ?? '']}`} · rev. {a.revision}</div>
                    {a.comment && <div className="alert-msg">{a.comment}</div>}
                    <div className="small muted">{a.decided_by_name} · {fmtDateTime(a.decided_at)}</div>
                  </div>
                </div>
              ))}
            </Card>
          )}

          <Card title="Denetim İzi" subtitle="Bu beyana ait değiştirilemez kayıtlar">
            {history.data ? <AuditTimeline items={history.data} /> : <Loading />}
            {history.data?.[0] && <div className="hash" style={{ marginTop: 10 }}>Son kayıt özeti: {shortHash(history.data[0].hash)}</div>}
          </Card>
        </div>
      </div>

      {modal && (
        <DecisionModal
          kind={modal}
          s={s}
          reasons={meta.rejectionReasons}
          onClose={() => setModal(null)}
          onDone={(next, msg) => {
            setModal(null);
            refresh(next);
            toast(msg);
          }}
        />
      )}
    </div>
  );
}

function DecisionModal({ kind, s, reasons, onClose, onDone }: {
  kind: 'approve' | 'reject';
  s: Submission;
  reasons: Record<string, string>;
  onClose: () => void;
  onDone: (s: Submission, msg: string) => void;
}) {
  const [reason, setReason] = useState(s.missing_documents.length ? 'MISSING_EVIDENCE' : s.breaches.length && !s.notes ? 'UNJUSTIFIED_THRESHOLD' : 'INCONSISTENT_DATA');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);

  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const next =
        kind === 'approve'
          ? await api.post<Submission>(`/submissions/${s.id}/approve`, { comment: comment || undefined })
          : await api.post<Submission>(`/submissions/${s.id}/reject`, { reason_code: reason, comment });
      onDone(next, kind === 'approve' ? `${s.reference_no} onaylandı` : `${s.reference_no} reddedildi`);
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={kind === 'approve' ? 'Beyanı onayla' : 'Beyanı reddet'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Vazgeç</button>
          <button className={`btn ${kind === 'approve' ? 'success' : 'danger solid'}`} disabled={busy} onClick={go}>
            {kind === 'approve' ? 'Onayı kaydet' : 'Reddi kaydet'}
          </button>
        </>
      }
    >
      <p>
        <span className="ref">{s.reference_no}</span> — {s.unit_name}, {s.period_label}
      </p>
      {err && <Notice kind="error">{err.message}{err.details && <ul>{err.details.map((d) => <li key={d.path}>{d.message}</li>)}</ul>}</Notice>}
      {kind === 'approve' && (s.breaches.length > 0 || s.missing_documents.length > 0) && (
        <Notice kind="warn">Bu beyanda açık kontrol uyarıları bulunmaktadır. Onay kararı ve gerekçesi denetim izine kaydedilecektir.</Notice>
      )}
      {kind === 'reject' && (
        <label className="field">
          Red gerekçesi
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {Object.entries(reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      )}
      <label className="field">
        {kind === 'approve' ? 'Onay notu (isteğe bağlı)' : 'Açıklama (zorunlu, en az 10 karakter)'}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={kind === 'reject' ? 'Veri giriş sorumlusuna iletilecek düzeltme talimatı' : ''} />
      </label>
      <p className="small muted">Bu karar geri alınamaz; zaman damgası, kullanıcı ve IP bilgisiyle değiştirilemez denetim izine yazılır.</p>
    </Modal>
  );
}
