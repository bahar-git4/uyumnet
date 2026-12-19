// Türkçe Excel ile uyumlu CSV (UTF-8 BOM, noktalı virgül ayırıcı)
export function toCsv(headers, rows) {
  const esc = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
}
