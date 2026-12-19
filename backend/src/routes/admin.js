import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { HttpError, requireRole, validate } from '../middleware/auth.js';
import { writeAudit, diff } from '../services/audit.js';
import { ROLES } from '../domain.js';

// --- Birimler ---------------------------------------------------------------
export const unitsRouter = Router();

unitsRouter.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT u.*,
            (SELECT count(*)::int FROM users x WHERE x.unit_id = u.id) AS user_count,
            COALESCE((SELECT json_agg(json_build_object('category', o.category, 'thresholds', o.thresholds) ORDER BY o.category)
                        FROM obligations o WHERE o.unit_id = u.id), '[]'::json) AS obligations
       FROM units u WHERE u.organization_id = $1 ORDER BY u.code`,
    [req.user.organizationId],
  );
  res.json(rows);
});

const unitSchema = z.object({
  code: z.string().trim().min(2).max(12).toUpperCase(),
  name: z.string().trim().min(3).max(120),
  responsible: z.string().trim().max(120).optional().nullable(),
  categories: z.array(z.enum(['ENERGY', 'WATER', 'WASTE'])).default([]),
});

unitsRouter.post('/', requireRole('ADMIN'), validate(unitSchema), async (req, res) => {
  const { code, name, responsible, categories } = req.valid;
  const id = await tx(async (db) => {
    const dup = await db.query('SELECT 1 FROM units WHERE organization_id = $1 AND code = $2', [req.user.organizationId, code]);
    if (dup.rows[0]) throw new HttpError(409, `${code} kodlu birim zaten mevcut.`);
    const ins = await db.query('INSERT INTO units (organization_id, code, name, responsible) VALUES ($1,$2,$3,$4) RETURNING id', [
      req.user.organizationId,
      code,
      name,
      responsible ?? null,
    ]);
    for (const c of categories) await db.query('INSERT INTO obligations (unit_id, category) VALUES ($1,$2)', [ins.rows[0].id, c]);
    await writeAudit(db, req.auditCtx, {
      action: 'UNIT_CREATED',
      entityType: 'unit',
      entityId: ins.rows[0].id,
      summary: `${code} — ${name} birimi oluşturuldu`,
      changes: { unit: { from: null, to: { code, name, responsible, categories } } },
    });
    return ins.rows[0].id;
  });
  res.status(201).json({ id });
});

// --- Kullanıcılar -----------------------------------------------------------
export const usersRouter = Router();
usersRouter.use(requireRole('ADMIN'));

usersRouter.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.email, u.title, u.role, u.unit_id, u.is_active, u.last_login_at, u.created_at, un.name AS unit_name
       FROM users u LEFT JOIN units un ON un.id = u.unit_id
      WHERE u.organization_id = $1 ORDER BY u.role, u.full_name`,
    [req.user.organizationId],
  );
  res.json(rows.map((r) => ({ ...r, role_label: ROLES[r.role] })));
});

const userSchema = z.object({
  full_name: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().email('Geçerli bir e-posta girin.'),
  title: z.string().trim().max(120).optional().nullable(),
  role: z.enum(Object.keys(ROLES)),
  unit_id: z.coerce.number().int().positive().optional().nullable(),
  password: z
    .string()
    .min(10, 'Parola en az 10 karakter olmalıdır.')
    .regex(/[A-ZÇĞİÖŞÜ]/, 'Parola en az bir büyük harf içermelidir.')
    .regex(/[0-9]/, 'Parola en az bir rakam içermelidir.'),
});

usersRouter.post('/', validate(userSchema), async (req, res) => {
  const v = req.valid;
  if (v.role === 'DATA_ENTRY' && !v.unit_id) throw new HttpError(422, 'Veri giriş sorumlusu için birim seçilmelidir.');
  const exists = await query('SELECT 1 FROM users WHERE email = $1', [v.email]);
  if (exists.rows[0]) throw new HttpError(409, 'Bu e-posta adresiyle kayıtlı bir kullanıcı zaten var.');
  const hash = await bcrypt.hash(v.password, 10);
  const id = await tx(async (db) => {
    const ins = await db.query(
      `INSERT INTO users (organization_id, unit_id, full_name, email, title, role, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [req.user.organizationId, v.unit_id ?? null, v.full_name, v.email, v.title ?? null, v.role, hash],
    );
    await writeAudit(db, req.auditCtx, {
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: ins.rows[0].id,
      summary: `${v.full_name} kullanıcısı ${ROLES[v.role]} rolüyle oluşturuldu`,
      changes: { user: { from: null, to: { email: v.email, role: v.role, unit_id: v.unit_id ?? null } } },
    });
    return ins.rows[0].id;
  });
  res.status(201).json({ id });
});

const patchSchema = z.object({
  role: z.enum(Object.keys(ROLES)).optional(),
  unit_id: z.coerce.number().int().positive().nullable().optional(),
  is_active: z.boolean().optional(),
  title: z.string().trim().max(120).nullable().optional(),
});

usersRouter.patch('/:id', validate(patchSchema), async (req, res) => {
  const id = Number(req.params.id);
  const before = (await query('SELECT id, full_name, role, unit_id, is_active, title FROM users WHERE id = $1 AND organization_id = $2', [id, req.user.organizationId])).rows[0];
  if (!before) throw new HttpError(404, 'Kullanıcı bulunamadı.');
  if (id === req.user.id && (req.valid.is_active === false || (req.valid.role && req.valid.role !== 'ADMIN'))) {
    throw new HttpError(409, 'Kendi hesabınızın yetkisini kaldıramaz veya hesabınızı pasifleştiremezsiniz.');
  }
  const after = { ...before, ...req.valid };
  const changes = diff(
    { role: before.role, unit_id: before.unit_id, is_active: before.is_active, title: before.title },
    { role: after.role, unit_id: after.unit_id, is_active: after.is_active, title: after.title },
  );
  await tx(async (db) => {
    await db.query('UPDATE users SET role = $1, unit_id = $2, is_active = $3, title = $4 WHERE id = $5', [
      after.role,
      after.unit_id,
      after.is_active,
      after.title,
      id,
    ]);
    if (after.is_active === false) await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
    if (Object.keys(changes).length) {
      await writeAudit(db, req.auditCtx, {
        action: changes.role ? 'USER_ROLE_CHANGED' : 'USER_UPDATED',
        entityType: 'user',
        entityId: id,
        summary: changes.role
          ? `${before.full_name} kullanıcısının rolü ${ROLES[before.role]} → ${ROLES[after.role]} olarak değiştirildi`
          : `${before.full_name} kullanıcı bilgileri güncellendi`,
        changes,
      });
    }
  });
  res.json({ ok: true });
});
