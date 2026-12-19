// Demo verisi: kurgusal bir organize sanayi bölgesi için 2026 yılı beyan geçmişi,
// iki jüri senaryosu ve tedarikçi uyum kayıtları üretir.
// Kullanım: npm run seed   (mevcut veritabanını ve depoyu sıfırlar)
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { initDb, tx, query, closeDb } from './db.js';
import { writeAudit } from './services/audit.js';
import { storeFile } from './services/storage.js';
import { CATEGORIES, OTHER_DOCUMENT, dueDateFor, periodLabel } from './domain.js';
import { makeReference } from './services/submissions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_PASSWORD = 'Demo2026!';

// --- Sıfırlama --------------------------------------------------------------
if (process.env.DATABASE_URL) {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
} else {
  fs.rmSync(path.join(ROOT, 'data'), { recursive: true, force: true });
}
fs.rmSync(path.join(ROOT, 'storage'), { recursive: true, force: true });
await initDb();

// --- Yardımcılar ------------------------------------------------------------
let seed = 20261219;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const jitter = (v, lo = 0.92, hi = 1.04) => Math.round(v * (lo + rand() * (hi - lo)));
const ascii = (s) =>
  s.replace(/[çÇğĞıİöÖşŞüÜ³]/g, (c) => ({ ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U', '³': '3' })[c]);

// Basit, geçerli tek sayfalık PDF üretir (kanıt belgesi örneği)
function makePdf(lines) {
  const text = lines
    .map((l, i) => `BT /F1 ${i === 0 ? 15 : 11} Tf 60 ${770 - i * 22} Td (${ascii(l).replace(/[()\\]/g, '\\$&')}) Tj ET`)
    .join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const at = (period, day, hour = 10, minute = 0) => {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(y, m, day, hour, minute); // bir sonraki ay
  return d;
};

// --- Kurum, birimler, kullanıcılar ------------------------------------------
const UNITS = [
  {
    code: 'ARIT', name: 'Atıksu Arıtma Tesisi', responsible: 'Kerem Yıldız',
    ob: { ENERGY: { electricity_kwh: 420000, natural_gas_m3: 6000 }, WATER: { mains_m3: 3200, well_m3: 1500 }, WASTE: { hazardous_kg: 3500 } },
    base: { ENERGY: { electricity_kwh: 385000, renewable_kwh: 42000, natural_gas_m3: 4200, diesel_l: 600 }, WATER: { mains_m3: 2700, well_m3: 1200, recycled_m3: 900, discharge_m3: 3300 }, WASTE: { hazardous_kg: 2900, non_hazardous_kg: 11800, recycled_kg: 5100 } },
  },
  {
    code: 'ENRJ', name: 'Enerji ve Altyapı Müdürlüğü', responsible: 'Ayşe Çelik',
    ob: { ENERGY: { electricity_kwh: 160000, natural_gas_m3: 18000 }, WATER: { mains_m3: 2500 } },
    base: { ENERGY: { electricity_kwh: 141000, renewable_kwh: 38000, natural_gas_m3: 12500, diesel_l: 900 }, WATER: { mains_m3: 2050, well_m3: 0, recycled_m3: 260, discharge_m3: 1800 } },
  },
  {
    code: 'IDAR', name: 'İdari Hizmetler Binası', responsible: 'Burak Şahin',
    ob: { ENERGY: { electricity_kwh: 60000, natural_gas_m3: 9000 }, WATER: { mains_m3: 900 }, WASTE: { hazardous_kg: 120 } },
    base: { ENERGY: { electricity_kwh: 51000, renewable_kwh: 6500, natural_gas_m3: 6200, diesel_l: 150 }, WATER: { mains_m3: 760, well_m3: 0, recycled_m3: 40, discharge_m3: 700 }, WASTE: { hazardous_kg: 85, non_hazardous_kg: 2300, recycled_kg: 1250 } },
  },
  {
    code: 'ATIK', name: 'Atık Yönetim Merkezi', responsible: 'Zeynep Arslan',
    ob: { ENERGY: { electricity_kwh: 95000, diesel_l: 4000 }, WASTE: { hazardous_kg: 8000 } },
    base: { ENERGY: { electricity_kwh: 84000, renewable_kwh: 0, natural_gas_m3: 1800, diesel_l: 3300 }, WASTE: { hazardous_kg: 7100, non_hazardous_kg: 42000, recycled_kg: 17500 } },
  },
  {
    code: 'LAB', name: 'Çevre Analiz Laboratuvarı', responsible: 'Can Öztürk',
    ob: { ENERGY: { electricity_kwh: 30000 }, WATER: { mains_m3: 400 }, WASTE: { hazardous_kg: 300 } },
    base: { ENERGY: { electricity_kwh: 26500, renewable_kwh: 0, natural_gas_m3: 1400, diesel_l: 0 }, WATER: { mains_m3: 330, well_m3: 0, recycled_m3: 0, discharge_m3: 310 }, WASTE: { hazardous_kg: 240, non_hazardous_kg: 620, recycled_kg: 180 } },
  },
];

const USERS = [
  { key: 'admin', full_name: 'Selin Aydoğan', email: 'yonetici@uyumnet.demo', title: 'Bilgi İşlem ve Sistem Yöneticisi', role: 'ADMIN' },
  { key: 'approver', full_name: 'Murat Kaya', email: 'onayci@uyumnet.demo', title: 'Çevre ve Sürdürülebilirlik Müdürü', role: 'APPROVER' },
  { key: 'auditor', full_name: 'Elif Demir', email: 'denetci@uyumnet.demo', title: 'İç Denetim Uzmanı', role: 'AUDITOR' },
  { key: 'ARIT', full_name: 'Kerem Yıldız', email: 'veri.aritma@uyumnet.demo', title: 'Tesis Mühendisi', role: 'DATA_ENTRY', unit: 'ARIT' },
  { key: 'ENRJ', full_name: 'Ayşe Çelik', email: 'veri.enerji@uyumnet.demo', title: 'Enerji Yöneticisi', role: 'DATA_ENTRY', unit: 'ENRJ' },
  { key: 'IDAR', full_name: 'Burak Şahin', email: 'veri.idari@uyumnet.demo', title: 'İdari İşler Şefi', role: 'DATA_ENTRY', unit: 'IDAR' },
  { key: 'ATIK', full_name: 'Zeynep Arslan', email: 'veri.atik@uyumnet.demo', title: 'Atık Yönetimi Sorumlusu', role: 'DATA_ENTRY', unit: 'ATIK' },
  { key: 'LAB', full_name: 'Can Öztürk', email: 'veri.lab@uyumnet.demo', title: 'Laboratuvar Sorumlusu', role: 'DATA_ENTRY', unit: 'LAB' },
];

const SEASON = {
  electricity_kwh: [1.06, 1.03, 0.98, 0.95, 0.97, 1.04, 1.1, 1.12, 1.0, 0.96, 0.99, 1.05],
  natural_gas_m3: [1.6, 1.45, 1.15, 0.8, 0.5, 0.35, 0.3, 0.3, 0.45, 0.8, 1.2, 1.5],
  renewable_kwh: [0.55, 0.7, 0.9, 1.05, 1.2, 1.3, 1.35, 1.3, 1.1, 0.85, 0.65, 0.5],
};

const result = await tx(async (db) => {
  const ip = () => `10.20.1.${10 + Math.floor(rand() * 60)}`;
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const ctx = (u) => ({ actor: u ? { id: u.id, name: u.full_name, role: u.role } : null, ip: ip(), userAgent: UA });

  const org = (
    await db.query(
      `INSERT INTO organizations (name, short_name, sector, tax_number, city) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      ['Yeşilvadi Organize Sanayi Bölgesi Müdürlüğü', 'Yeşilvadi OSB', 'Organize Sanayi Bölgesi', '9990001234', 'Kocaeli'],
    )
  ).rows[0];

  await writeAudit(db, ctx(null), {
    action: 'SYSTEM_INITIALIZED',
    entityType: 'organization',
    entityId: org.id,
    summary: `${org.name} için UyumNet kurulumu tamamlandı`,
    occurredAt: new Date(2026, 0, 2, 9, 0),
  });

  const unitIds = {};
  for (const u of UNITS) {
    const r = await db.query('INSERT INTO units (organization_id, code, name, responsible) VALUES ($1,$2,$3,$4) RETURNING id', [org.id, u.code, u.name, u.responsible]);
    unitIds[u.code] = r.rows[0].id;
    for (const [cat, th] of Object.entries(u.ob)) {
      await db.query('INSERT INTO obligations (unit_id, category, thresholds) VALUES ($1,$2,$3::jsonb)', [r.rows[0].id, cat, JSON.stringify(th)]);
    }
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = {};
  for (const u of USERS) {
    const r = await db.query(
      `INSERT INTO users (organization_id, unit_id, full_name, email, title, role, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [org.id, u.unit ? unitIds[u.unit] : null, u.full_name, u.email, u.title, u.role, hash],
    );
    users[u.key] = r.rows[0];
  }
  await writeAudit(db, ctx(users.admin), {
    action: 'UNIT_CREATED',
    entityType: 'unit',
    summary: `${UNITS.length} birim ve beyan yükümlülükleri tanımlandı`,
    occurredAt: new Date(2026, 0, 2, 9, 30),
  });
  for (const u of USERS) {
    await writeAudit(db, ctx(users.admin), {
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: users[u.key].id,
      summary: `${u.full_name} kullanıcısı oluşturuldu`,
      changes: { user: { from: null, to: { email: u.email, role: u.role } } },
      occurredAt: new Date(2026, 0, 2, 10, USERS.indexOf(u) * 3),
    });
  }

  // --- Beyan geçmişi ----------------------------------------------------------
  const events = []; // { time, run }
  const addEvent = (time, run) => events.push({ time, run });

  const periods = Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);

  // Özel durumlar
  const special = {
    'ARIT|ENERGY|2026-11': 'SCENARIO_APPROVE',
    'ATIK|WASTE|2026-11': 'SCENARIO_REJECT',
    'ENRJ|ENERGY|2026-11': 'PENDING_JUSTIFIED',
    'ENRJ|WATER|2026-11': 'PENDING',
    'IDAR|ENERGY|2026-11': 'DRAFT',
    'IDAR|WATER|2026-11': 'REJECTED',
    'LAB|ENERGY|2026-11': 'MISSING',
    'LAB|WATER|2026-10': 'MISSING',
    'ATIK|WASTE|2026-06': 'REJECT_THEN_APPROVE',
    'ARIT|ENERGY|2026-08': 'BREACH_APPROVED',
  };

  const state = { pdfCounter: 0 };

  async function addEvidence(sub, docType, version, uploader, time, extra = []) {
    state.pdfCounter += 1;
    const unit = UNITS.find((u) => unitIds[u.code] === sub.unit_id);
    const pdf = makePdf([
      `${docType}`,
      `Kurum: Yesilvadi OSB - ${unit.name}`,
      `Donem: ${periodLabel(sub.period)}`,
      `Belge No: YV-${sub.period.replace('-', '')}-${String(state.pdfCounter).padStart(5, '0')}`,
      ...extra,
      'Bu belge UyumNet demo verisi olarak uretilmistir (kurgusal).',
    ]);
    const { sha256, storageKey } = storeFile(pdf);
    const fileName = `${ascii(docType).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${sub.period}${version > 1 ? `-v${version}` : ''}.pdf`;
    await db.query(
      `INSERT INTO evidence_files (submission_id, document_type, original_name, mime_type, size_bytes, sha256, version, storage_key, uploaded_by, created_at)
       VALUES ($1,$2,$3,'application/pdf',$4,$5,$6,$7,$8,$9)`,
      [sub.id, docType, fileName, pdf.length, sha256, version, storageKey, uploader.id, time.toISOString()],
    );
    await writeAudit(db, ctx(uploader), {
      action: 'EVIDENCE_UPLOADED',
      entityType: 'submission',
      entityId: sub.id,
      summary: `${sub.reference_no} için "${docType}" yüklendi (v${version}, ${fileName})`,
      changes: { evidence: { from: null, to: { document_type: docType, version, sha256, size: pdf.length } } },
      occurredAt: time,
    });
  }

  for (const p of periods) {
    const mIdx = Number(p.slice(5)) - 1;
    for (const u of UNITS) {
      for (const cat of Object.keys(u.ob)) {
        const key = `${u.code}|${cat}|${p}`;
        const kind = special[key] ?? 'APPROVED';
        if (kind === 'MISSING') continue;
        const entry = users[u.code];
        const approver = users.approver;
        const offset = UNITS.indexOf(u) + Object.keys(u.ob).indexOf(cat);

        const data = {};
        for (const f of CATEGORIES[cat].fields) {
          const base = u.base[cat][f.key] ?? 0;
          const season = SEASON[f.key]?.[mIdx] ?? 1;
          data[f.key] = base === 0 ? 0 : jitter(base * season);
        }
        // Eşik altı garantisi (özel senaryolar hariç)
        for (const [k, lim] of Object.entries(u.ob[cat])) if (data[k] > lim) data[k] = Math.round(lim * (0.9 + rand() * 0.07));
        let notes = null;
        if (kind === 'BREACH_APPROVED') {
          data.electricity_kwh = 438600;
          notes = 'Ağustos ayında yaşanan aşırı sıcaklıklar nedeniyle havalandırma blowerları tam kapasite çalıştırılmıştır. Ek tüketim bakım raporu ile belgelenmiştir.';
        }
        if (kind === 'SCENARIO_APPROVE') {
          Object.assign(data, { electricity_kwh: 398450, renewable_kwh: 24300, natural_gas_m3: 5120, diesel_l: 540 });
          notes = 'Kasım dönemi sayaç okumaları dağıtım şirketi faturası ile karşılaştırılmış, fark bulunmamıştır.';
        }
        if (kind === 'SCENARIO_REJECT') {
          Object.assign(data, { hazardous_kg: 9450, non_hazardous_kg: 23800, recycled_kg: 21000 });
        }
        if (kind === 'PENDING_JUSTIFIED') {
          data.electricity_kwh = 171200;
          notes = 'Kuzey pompa istasyonu 4 Kasım 2026 itibarıyla devreye alınmıştır; eşik değerinin 2027 bütçesinde revize edilmesi talep edilecektir.';
        }

        const createdAt = at(p, 2 + (offset % 5), 9 + (offset % 6), 10 + offset * 3);
        const submitAt = new Date(createdAt.getTime() + (1 + (offset % 3)) * 86400000 + 2 * 3600000);
        const decideAt = new Date(submitAt.getTime() + (1 + (offset % 2)) * 86400000 + 3 * 3600000);

        addEvent(createdAt, async () => {
          const ins = await db.query(
            `INSERT INTO submissions (reference_no, organization_id, unit_id, category, period, period_type, status, data, notes, due_date, created_by, created_at, updated_at)
             VALUES ('TEMP-' || md5(random()::text), $1,$2,$3,$4,'MONTHLY','DRAFT',$5::jsonb,$6,$7,$8,$9,$9) RETURNING *`,
            [org.id, unitIds[u.code], cat, p, JSON.stringify(data), notes, dueDateFor(p), entry.id, createdAt.toISOString()],
          );
          const sub = ins.rows[0];
          sub.reference_no = makeReference(cat, p, sub.id);
          await db.query('UPDATE submissions SET reference_no = $1 WHERE id = $2', [sub.reference_no, sub.id]);
          await writeAudit(db, ctx(entry), {
            action: 'SUBMISSION_CREATED',
            entityType: 'submission',
            entityId: sub.id,
            summary: `${sub.reference_no} numaralı ${CATEGORIES[cat].label} beyanı taslak olarak oluşturuldu (${u.name}, ${periodLabel(p)})`,
            changes: { status: { from: null, to: 'DRAFT' }, data: { from: null, to: data } },
            occurredAt: createdAt,
          });

          // Kanıt belgeleri
          let t = new Date(createdAt.getTime() + 40 * 60000);
          const docs = kind === 'SCENARIO_REJECT' ? [OTHER_DOCUMENT] : CATEGORIES[cat].requiredDocuments;
          for (const d of docs) {
            const extra = kind === 'SCENARIO_REJECT' ? ['Kantar tartim fisi ozeti - imzasiz'] : Object.entries(data).slice(0, 2).map(([k, v]) => `${k}: ${v}`);
            await addEvidence(sub, d, 1, entry, t, extra);
            t = new Date(t.getTime() + 12 * 60000);
          }
          if (kind === 'DRAFT') return;

          const doSubmit = async (time, revision) => {
            await db.query(`UPDATE submissions SET status='SUBMITTED', submitted_by=$1, submitted_at=$2, updated_at=$2 WHERE id=$3`, [entry.id, time.toISOString(), sub.id]);
            await writeAudit(db, ctx(entry), {
              action: 'SUBMISSION_SUBMITTED',
              entityType: 'submission',
              entityId: sub.id,
              summary: `${sub.reference_no} onaya gönderildi (revizyon ${revision})`,
              changes: { status: { from: 'DRAFT', to: 'SUBMITTED' } },
              occurredAt: time,
            });
          };
          const doDecide = async (time, decision, revision, reason, comment) => {
            await db.query(`UPDATE submissions SET status=$1, decided_at=$2, updated_at=$2 WHERE id=$3`, [decision, time.toISOString(), sub.id]);
            await db.query(
              `INSERT INTO approvals (submission_id, revision, decision, reason_code, comment, decided_by, decided_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [sub.id, revision, decision, reason ?? null, comment ?? null, approver.id, time.toISOString()],
            );
            await writeAudit(db, ctx(approver), {
              action: decision === 'APPROVED' ? 'SUBMISSION_APPROVED' : 'SUBMISSION_REJECTED',
              entityType: 'submission',
              entityId: sub.id,
              summary: decision === 'APPROVED' ? `${sub.reference_no} onaylandı` : `${sub.reference_no} reddedildi — ${comment}`,
              changes: {
                status: { from: 'SUBMITTED', to: decision },
                ...(reason ? { reason: { from: null, to: { code: reason, comment } } } : {}),
              },
              occurredAt: time,
            });
          };

          addEvent(submitAt, () => doSubmit(submitAt, 1));
          if (['SCENARIO_APPROVE', 'SCENARIO_REJECT', 'PENDING', 'PENDING_JUSTIFIED'].includes(kind)) return;

          if (kind === 'REJECTED') {
            addEvent(decideAt, () =>
              doDecide(decideAt, 'REJECTED', 1, 'INCONSISTENT_DATA', 'Şebeke suyu değeri sayaç tutanağındaki okuma ile uyuşmuyor (tutanak: 812 m³). Lütfen düzeltiniz.'),
            );
            return;
          }
          if (kind === 'REJECT_THEN_APPROVE') {
            addEvent(decideAt, () =>
              doDecide(decideAt, 'REJECTED', 1, 'MISSING_EVIDENCE', 'Ulusal Atık Taşıma Formu ikinci sayfası eksik yüklenmiştir; tam belgeyi yükleyiniz.'),
            );
            const reviseAt = new Date(decideAt.getTime() + 20 * 3600000);
            addEvent(reviseAt, async () => {
              await db.query(`UPDATE submissions SET status='DRAFT', revision=2, submitted_at=NULL, submitted_by=NULL, decided_at=NULL WHERE id=$1`, [sub.id]);
              await writeAudit(db, ctx(entry), {
                action: 'SUBMISSION_REVISION_OPENED',
                entityType: 'submission',
                entityId: sub.id,
                summary: `${sub.reference_no} için revizyon 2 açıldı`,
                changes: { status: { from: 'REJECTED', to: 'DRAFT' }, revision: { from: 1, to: 2 } },
                occurredAt: reviseAt,
              });
              await addEvidence(sub, 'Ulusal Atık Taşıma Formu', 2, entry, new Date(reviseAt.getTime() + 30 * 60000), ['Tam belge - 2 sayfa']);
            });
            const resubmit = new Date(reviseAt.getTime() + 2 * 3600000);
            addEvent(resubmit, () => doSubmit(resubmit, 2));
            const reApprove = new Date(resubmit.getTime() + 26 * 3600000);
            addEvent(reApprove, () => doDecide(reApprove, 'APPROVED', 2, null, 'Eksik belge tamamlandı, kontrol edildi.'));
            return;
          }
          addEvent(decideAt, () => doDecide(decideAt, 'APPROVED', 1, null, kind === 'BREACH_APPROVED' ? 'Eşik aşımı gerekçesi ve bakım raporu yeterli bulunmuştur.' : null));
        });
      }
    }
  }

  // Ara ara oturum kayıtları
  for (const p of periods) {
    for (const k of ['approver', 'auditor']) {
      const t = at(p, 9, 8, 45);
      addEvent(t, () =>
        writeAudit(db, ctx(users[k]), { action: 'AUTH_LOGIN', entityType: 'user', entityId: users[k].id, summary: `${users[k].full_name} sisteme giriş yaptı`, occurredAt: t }),
      );
    }
  }
  const failT = new Date(2026, 11, 16, 23, 41);
  addEvent(failT, () =>
    writeAudit(db, { actor: null, ip: '185.122.40.17', userAgent: 'python-requests/2.32' }, {
      action: 'AUTH_LOGIN_FAILED',
      entityType: 'user',
      entityId: users.admin.id,
      summary: 'Başarısız giriş denemesi: yonetici@uyumnet.demo',
      changes: { email: 'yonetici@uyumnet.demo' },
      occurredAt: failT,
    }),
  );

  // Olayları zaman sırasıyla işle (iç içe eklenen olaylar dahil)
  while (events.length) {
    events.sort((a, b) => a.time - b.time);
    const e = events.shift();
    await e.run();
  }

  // --- Tedarikçiler -----------------------------------------------------------
  const SUPPLIERS = [
    {
      name: 'Demirhan Endüstriyel Atık Bertaraf A.Ş.', tax: '9990005501', category: 'Atık Taşıma ve Bertaraf', contact: 'Hakan Demirhan', email: 'uyum@demirhan-atik.demo',
      docs: { 'ISO 14001 Çevre Yönetim Sistemi Sertifikası': '2027-09-30', 'Atık Taşıma / Bertaraf Lisansı': '2026-11-30', 'Tedarikçi Davranış Kuralları Taahhütnamesi': '2027-12-31' },
    },
    {
      name: 'Ekovolt Elektrik Toptan Satış Ltd. Şti.', tax: '9990005502', category: 'Enerji Tedariki', contact: 'Deniz Akın', email: 'kurumsal@ekovolt.demo',
      docs: { 'ISO 14001 Çevre Yönetim Sistemi Sertifikası': '2028-03-31', 'Karbon Ayak İzi Beyanı': '2027-06-30', 'Tedarikçi Davranış Kuralları Taahhütnamesi': '2027-12-31' },
    },
    {
      name: 'Kuzeyhat Lojistik ve Taşımacılık A.Ş.', tax: '9990005503', category: 'Lojistik', contact: 'Ozan Ergin', email: 'kalite@kuzeyhat.demo',
      docs: { 'ISO 45001 İSG Yönetim Sistemi Sertifikası': '2027-04-15', 'Karbon Ayak İzi Beyanı': null, 'Tedarikçi Davranış Kuralları Taahhütnamesi': '2027-12-31' },
    },
    {
      name: 'Arıkan Proses Kimyasalları San. A.Ş.', tax: '9990005504', category: 'Kimyasal Tedarik', contact: 'Merve Arıkan', email: 'sertifika@arikankimya.demo',
      docs: { 'ISO 14001 Çevre Yönetim Sistemi Sertifikası': '2027-01-10', 'ISO 45001 İSG Yönetim Sistemi Sertifikası': '2027-08-01', 'Tedarikçi Davranış Kuralları Taahhütnamesi': '2027-12-31' },
    },
    {
      name: 'Toroslu Ambalaj Sanayi Ltd. Şti.', tax: '9990005505', category: 'Ambalaj', contact: 'Sibel Toroslu', email: 'info@torosluambalaj.demo',
      docs: { 'ISO 14001 Çevre Yönetim Sistemi Sertifikası': '2028-05-20', 'Tedarikçi Davranış Kuralları Taahhütnamesi': '2027-12-31' },
    },
  ];
  for (const [i, s] of SUPPLIERS.entries()) {
    const r = await db.query(
      `INSERT INTO suppliers (organization_id, name, tax_number, category, contact_name, contact_email, required_documents) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [org.id, s.name, s.tax, s.category, s.contact, s.email, JSON.stringify(Object.keys(s.docs))],
    );
    const t = new Date(2026, 11, 1, 10, i * 7);
    await writeAudit(db, ctx(users.approver), {
      action: 'SUPPLIER_CREATED',
      entityType: 'supplier',
      entityId: r.rows[0].id,
      summary: `${s.name} tedarikçi olarak kaydedildi`,
      occurredAt: t,
    });
    for (const [doc, until] of Object.entries(s.docs)) {
      if (!until) continue;
      const pdf = makePdf([doc, `Tedarikci: ${s.name}`, `Gecerlilik: ${until}`, 'UyumNet demo verisi (kurgusal).']);
      const { sha256, storageKey } = storeFile(pdf);
      await db.query(
        `INSERT INTO evidence_files (supplier_id, document_type, original_name, mime_type, size_bytes, sha256, version, storage_key, valid_until, uploaded_by, created_at)
         VALUES ($1,$2,$3,'application/pdf',$4,$5,1,$6,$7,$8,$9)`,
        [r.rows[0].id, doc, `${ascii(doc).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, pdf.length, sha256, storageKey, until, users.approver.id, t.toISOString()],
      );
    }
  }

  return { org };
});

const counts = (await query(`SELECT (SELECT count(*)::int FROM submissions) s, (SELECT count(*)::int FROM audit_logs) a, (SELECT count(*)::int FROM evidence_files) e`)).rows[0];
console.log(`\n✔ ${result.org.name} demo verisi yüklendi.`);
console.log(`  ${counts.s} beyan, ${counts.e} kanıt belgesi, ${counts.a} denetim kaydı\n`);
console.log('  Demo hesapları (parola: ' + DEMO_PASSWORD + ')');
for (const u of USERS) console.log(`   - ${u.email.padEnd(28)} ${u.role}`);
await closeDb();
