// Veritabanı katmanı.
// DATABASE_URL tanımlıysa gerçek PostgreSQL sunucusuna (pg) bağlanır;
// tanımlı değilse kurulum gerektirmeyen gömülü PostgreSQL (PGlite) kullanılır.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let driver = null; // { query(text, params), tx(fn), exec(sql), kind }

async function createPgDriver(url) {
  const { default: pg } = await import('pg');
  // DATE kolonlarını 'YYYY-MM-DD' metni olarak döndür (saat dilimi kaymasını önler)
  pg.types.setTypeParser(1082, (v) => v);
  const pool = new pg.Pool({ connectionString: url });
  return {
    kind: 'postgresql',
    close: () => pool.end(),
    query: (text, params = []) => pool.query(text, params),
    exec: (sql) => pool.query(sql),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: (t, p = []) => client.query(t, p) });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

async function createPgliteDriver() {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const dataDir = path.join(ROOT, 'data', 'pgdata');
  fs.mkdirSync(dataDir, { recursive: true });
  const db = await PGlite.create(dataDir, {
    parsers: { [types.DATE]: (v) => v },
  });
  return {
    kind: 'pglite (gömülü PostgreSQL)',
    close: () => db.close(),
    query: (text, params = []) => db.query(text, params),
    exec: (sql) => db.exec(sql),
    tx: (fn) => db.transaction((t) => fn({ query: (q, p = []) => t.query(q, p) })),
  };
}

export async function initDb() {
  if (driver) return driver;
  driver = process.env.DATABASE_URL
    ? await createPgDriver(process.env.DATABASE_URL)
    : await createPgliteDriver();
  const schema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  await driver.exec(schema);
  return driver;
}

export function query(text, params) {
  return driver.query(text, params);
}

export function tx(fn) {
  return driver.tx(fn);
}

// Temiz kapanış: gömülü veritabanının diske düzgün yazılması için gereklidir
export async function closeDb() {
  if (driver) await driver.close();
  driver = null;
}

export function dbKind() {
  return driver?.kind;
}

export const paths = {
  root: ROOT,
  storage: path.join(ROOT, 'storage'),
};
