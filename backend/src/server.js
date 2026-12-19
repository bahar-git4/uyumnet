import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { initDb, dbKind, paths, closeDb } from './db.js';
import { auditContext, verifyToken, HttpError } from './middleware/auth.js';
import authRouter from './routes/auth.js';
import submissionsRouter from './routes/submissions.js';
import evidenceRouter from './routes/evidence.js';
import auditRouter from './routes/audit.js';
import { suppliersRouter, publicRouter } from './routes/suppliers.js';
import { unitsRouter, usersRouter } from './routes/admin.js';
import { metaRouter, dashboardRouter, reportsRouter } from './routes/reports.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET tanımlı değil. backend/.env dosyasını kontrol edin.');
  process.exit(1);
}

await initDb();

const app = express();
app.set('trust proxy', 'loopback');
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/], exposedHeaders: ['Content-Disposition', 'X-Content-SHA256'] }));
app.use(express.json({ limit: '1mb' }));
app.use(auditContext);

app.get('/api/health', (req, res) => res.json({ status: 'ok', database: dbKind(), time: new Date().toISOString() }));

// Kimlik doğrulaması gerektirmeyen uçlar
app.use('/api/auth', authRouter);
app.use('/api/public', publicRouter);

// Kimlik doğrulaması gerektiren uçlar
app.use('/api', verifyToken);
app.use('/api/meta', metaRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/submissions', submissionsRouter);
app.use('/api/evidence', evidenceRouter);
app.use('/api/audit-logs', auditRouter);
app.use('/api/suppliers', suppliersRouter);
app.use('/api/units', unitsRouter);
app.use('/api/users', usersRouter);
app.use('/api/reports', reportsRouter);

app.use('/api', (req, res) => res.status(404).json({ error: 'Kaynak bulunamadı.' }));

// Derlenmiş arayüz varsa aynı porttan sun (tek komutla demo)
const dist = path.resolve(paths.root, '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Merkezi hata yönetimi
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Dosya boyutu 15 MB sınırını aşıyor.' });
  console.error(err);
  res.status(500).json({ error: 'Beklenmeyen bir sunucu hatası oluştu.' });
});

const port = Number(process.env.PORT || 4000);
const server = app.listen(port, () => {
  console.log(`UyumNet API http://localhost:${port} adresinde çalışıyor — veritabanı: ${dbKind()}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close();
    closeDb().finally(() => process.exit(0));
  });
}
