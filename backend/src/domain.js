// Alan (domain) tanımları: beyan kategorileri, göstergeler, emisyon katsayıları, roller.

export const ROLES = {
  ADMIN: 'Sistem Yöneticisi',
  DATA_ENTRY: 'Veri Giriş Sorumlusu',
  AUDITOR: 'İç Denetçi',
  APPROVER: 'Onaycı',
};

export const STATUSES = {
  DRAFT: 'Taslak',
  SUBMITTED: 'Onay Bekliyor',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};

// Emisyon katsayıları (kg CO2e / birim). Gösterim amaçlı örnek değerlerdir;
// kurumun kullandığı resmi katsayı seti ile değiştirilmelidir.
export const EMISSION_FACTORS = {
  electricity_kwh: 0.442,
  natural_gas_m3: 2.15,
  diesel_l: 2.68,
};

export const CATEGORIES = {
  ENERGY: {
    label: 'Enerji Tüketimi',
    fields: [
      { key: 'electricity_kwh', label: 'Şebeke elektrik tüketimi', unit: 'kWh' },
      { key: 'renewable_kwh', label: 'Yenilenebilir (GES) üretim', unit: 'kWh' },
      { key: 'natural_gas_m3', label: 'Doğal gaz tüketimi', unit: 'Sm³' },
      { key: 'diesel_l', label: 'Motorin (jeneratör / araç)', unit: 'L' },
    ],
    requiredDocuments: ['Elektrik Faturası', 'Doğal Gaz Faturası'],
  },
  WATER: {
    label: 'Su Kullanımı',
    fields: [
      { key: 'mains_m3', label: 'Şebeke suyu', unit: 'm³' },
      { key: 'well_m3', label: 'Kuyu suyu', unit: 'm³' },
      { key: 'recycled_m3', label: 'Geri kazanılan su', unit: 'm³' },
      { key: 'discharge_m3', label: 'Deşarj edilen atık su', unit: 'm³' },
    ],
    requiredDocuments: ['Su Faturası / Sayaç Tutanağı'],
  },
  WASTE: {
    label: 'Atık Yönetimi',
    fields: [
      { key: 'hazardous_kg', label: 'Tehlikeli atık', unit: 'kg' },
      { key: 'non_hazardous_kg', label: 'Tehlikesiz atık', unit: 'kg' },
      { key: 'recycled_kg', label: 'Geri dönüşüme gönderilen', unit: 'kg' },
    ],
    requiredDocuments: ['Ulusal Atık Taşıma Formu'],
  },
};

export const OTHER_DOCUMENT = 'Diğer Destekleyici Belge';

export const REJECTION_REASONS = {
  MISSING_EVIDENCE: 'Eksik veya uyumsuz kanıt belgesi',
  INCONSISTENT_DATA: 'Hatalı veya tutarsız veri',
  UNJUSTIFIED_THRESHOLD: 'Eşik aşımı gerekçelendirilmemiş',
  WRONG_PERIOD: 'Hatalı dönem / birim seçimi',
  OTHER: 'Diğer',
};

export const SUPPLIER_DOCUMENTS = [
  'ISO 14001 Çevre Yönetim Sistemi Sertifikası',
  'ISO 45001 İSG Yönetim Sistemi Sertifikası',
  'Atık Taşıma / Bertaraf Lisansı',
  'Karbon Ayak İzi Beyanı',
  'Tedarikçi Davranış Kuralları Taahhütnamesi',
];

// --- Hesaplamalar -----------------------------------------------------------

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function computeMetrics(category, data = {}) {
  if (category === 'ENERGY') {
    const elec = num(data.electricity_kwh);
    const co2Kg =
      elec * EMISSION_FACTORS.electricity_kwh +
      num(data.natural_gas_m3) * EMISSION_FACTORS.natural_gas_m3 +
      num(data.diesel_l) * EMISSION_FACTORS.diesel_l;
    const renewable = num(data.renewable_kwh);
    return {
      co2e_t: round(co2Kg / 1000, 2),
      renewable_share: elec + renewable > 0 ? round((renewable / (elec + renewable)) * 100, 1) : 0,
    };
  }
  if (category === 'WATER') {
    const total = num(data.mains_m3) + num(data.well_m3);
    return {
      total_withdrawal_m3: total,
      reuse_share: total > 0 ? round((num(data.recycled_m3) / total) * 100, 1) : 0,
    };
  }
  if (category === 'WASTE') {
    const total = num(data.hazardous_kg) + num(data.non_hazardous_kg);
    return {
      total_kg: total,
      recycling_rate: total > 0 ? round((num(data.recycled_kg) / total) * 100, 1) : 0,
    };
  }
  return {};
}

export function thresholdBreaches(category, data = {}, thresholds = {}) {
  const fields = CATEGORIES[category]?.fields ?? [];
  const out = [];
  for (const f of fields) {
    const limit = thresholds[f.key];
    if (limit == null) continue;
    const value = num(data[f.key]);
    if (value > limit) {
      out.push({
        field: f.key,
        label: f.label,
        unit: f.unit,
        value,
        limit,
        exceedPct: round(((value - limit) / limit) * 100, 1),
      });
    }
  }
  return out;
}

export function missingDocuments(category, evidence = []) {
  const have = new Set(evidence.map((e) => e.document_type));
  return (CATEGORIES[category]?.requiredDocuments ?? []).filter((d) => !have.has(d));
}

// --- Dönem yardımcıları -----------------------------------------------------

export function dueDateFor(period) {
  // Aylık dönem 'YYYY-MM' → bir sonraki ayın 15'i
  const [y, m] = period.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-15`;
}

export function periodLabel(period) {
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const [y, m] = period.split('-').map(Number);
  return `${months[m - 1]} ${y}`;
}

export function recentPeriods(count, today = new Date()) {
  // Bugünden geriye doğru 'count' adet tamamlanmış ay (içinde bulunulan ay hariç)
  const out = [];
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1));
  for (let i = 0; i < count; i++) {
    d.setUTCMonth(d.getUTCMonth() - 1);
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round(v, digits) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
