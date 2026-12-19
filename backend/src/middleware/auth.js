import jwt from 'jsonwebtoken';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Erişim token'ını doğrular ve req.user'a yerleştirir
export function verifyToken(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Oturum bulunamadı. Lütfen giriş yapın.' });
  }
  try {
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    req.user = {
      id: decoded.sub,
      name: decoded.name,
      role: decoded.role,
      organizationId: decoded.org,
      unitId: decoded.unit ?? null,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Oturum süresi doldu.', code: 'TOKEN_EXPIRED' });
  }
}

// Yalnızca belirtilen rollerin erişimine izin verir
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Bu işlem için yetkiniz bulunmamaktadır.' });
    }
    next();
  };
}

// Denetim izi için istek bağlamı (kim, nereden)
export function auditContext(req, res, next) {
  req.auditCtx = {
    get actor() {
      return req.user ?? null;
    },
    ip: (req.headers['x-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? '').replace('::ffff:', ''),
    userAgent: req.headers['user-agent']?.slice(0, 200) ?? null,
  };
  next();
}

export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source] ?? {});
    if (!parsed.success) {
      return res.status(422).json({
        error: 'Gönderilen veriler doğrulanamadı.',
        details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    req.valid = parsed.data;
    next();
  };
}
