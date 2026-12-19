// İçerik adresli dosya deposu: dosyalar SHA-256 özetleriyle saklanır.
// Aynı içerik iki kez saklanmaz; özet, dosyanın değişmediğinin kanıtıdır.
// S3 uyumlu bir depoya geçiş için yalnızca bu modülün değiştirilmesi yeterlidir.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../db.js';

export function storeFile(buffer) {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const storageKey = `${sha256.slice(0, 2)}/${sha256}`;
  const full = path.join(paths.storage, storageKey);
  if (!fs.existsSync(full)) {
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buffer);
  }
  return { sha256, storageKey };
}

export function filePath(storageKey) {
  return path.join(paths.storage, storageKey);
}

export function rehash(storageKey) {
  const full = filePath(storageKey);
  if (!fs.existsSync(full)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
}
