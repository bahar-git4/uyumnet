import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { writeAudit } from '../services/audit.js';
import { validate, verifyToken } from '../middleware/auth.js';
import { ROLES } from '../domain.js';

const router = Router();
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Basit kaba kuvvet koruması: 15 dakikada e-posta+IP başına 5 başarısız deneme
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
function tooManyAttempts(key) {
  const rec = failures.get(key);
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return rec.count >= 5;
}
function recordFailure(key) {
  const rec = failures.get(key);
  if (!rec || Date.now() - rec.first > WINDOW_MS) failures.set(key, { count: 1, first: Date.now() });
  else rec.count += 1;
}

function signAccess(user) {
  return jwt.sign(
    { sub: user.id, name: user.full_name, role: user.role, org: user.organization_id, unit: user.unit_id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.ACCESS_TOKEN_TTL || '15m' },
  );
}

async function issueRefresh(db, userId) {
  const token = crypto.randomBytes(40).toString('base64url');
  const days = Number(process.env.REFRESH_TOKEN_DAYS || 7);
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`,
    [userId, sha256(token), String(days)],
  );
  return token;
}

async function publicUser(id) {
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.email, u.title, u.role, u.unit_id, un.name AS unit_name,
            o.id AS organization_id, o.name AS organization_name
       FROM users u
       JOIN organizations o ON o.id = u.organization_id
       LEFT JOIN units un ON un.id = u.unit_id
      WHERE u.id = $1`,
    [id],
  );
  const u = rows[0];
  return u && { ...u, role_label: ROLES[u.role] };
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Geçerli bir e-posta adresi girin.'),
  password: z.string().min(1, 'Parola zorunludur.'),
});

router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid;
  const key = `${email}|${req.auditCtx.ip}`;
  if (tooManyAttempts(key)) {
    return res.status(429).json({ error: 'Çok sayıda başarısız deneme. Lütfen 15 dakika sonra tekrar deneyin.' });
  }
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const ok = user && user.is_active && (await bcrypt.compare(password, user.password_hash));
  if (!ok) {
    recordFailure(key);
    await tx((db) =>
      writeAudit(db, { ...req.auditCtx, actor: null }, {
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: user?.id ?? null,
        summary: `Başarısız giriş denemesi: ${email}`,
        changes: { email },
      }),
    );
    return res.status(401).json({ error: 'E-posta adresi veya parola hatalı.' });
  }
  failures.delete(key);
  const refreshToken = await tx(async (db) => {
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    await writeAudit(db, { ...req.auditCtx, actor: { id: user.id, name: user.full_name, role: user.role } }, {
      action: 'AUTH_LOGIN',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.full_name} sisteme giriş yaptı`,
    });
    return issueRefresh(db, user.id);
  });
  res.json({ accessToken: signAccess(user), refreshToken, user: await publicUser(user.id) });
});

router.post('/refresh', validate(z.object({ refreshToken: z.string().min(10) })), async (req, res) => {
  const hash = sha256(req.valid.refreshToken);
  const result = await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT rt.*, u.is_active FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
        WHERE rt.token_hash = $1`,
      [hash],
    );
    const rt = rows[0];
    if (!rt || rt.revoked_at || new Date(rt.expires_at) < new Date() || !rt.is_active) return null;
    // Rotasyon: kullanılan refresh token iptal edilir, yenisi verilir
    await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [rt.id]);
    const next = await issueRefresh(db, rt.user_id);
    const u = (await db.query('SELECT * FROM users WHERE id = $1', [rt.user_id])).rows[0];
    return { refreshToken: next, accessToken: signAccess(u) };
  });
  if (!result) return res.status(401).json({ error: 'Oturum yenilenemedi. Lütfen tekrar giriş yapın.' });
  res.json(result);
});

router.post('/logout', verifyToken, async (req, res) => {
  const token = req.body?.refreshToken;
  await tx(async (db) => {
    if (token) await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1', [sha256(token)]);
    await writeAudit(db, req.auditCtx, {
      action: 'AUTH_LOGOUT',
      entityType: 'user',
      entityId: req.user.id,
      summary: `${req.user.name} oturumu kapattı`,
    });
  });
  res.json({ ok: true });
});

router.get('/me', verifyToken, async (req, res) => {
  res.json(await publicUser(req.user.id));
});

export default router;
