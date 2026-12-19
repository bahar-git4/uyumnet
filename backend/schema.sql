-- UyumNet — Kurumsal Sürdürülebilirlik, Uygunluk ve İzlenebilirlik Platformu
-- PostgreSQL şeması (PostgreSQL 15+ / PGlite uyumlu)

CREATE TABLE IF NOT EXISTS organizations (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  short_name    text,
  sector        text,
  tax_number    text,
  city          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS units (
  id               serial PRIMARY KEY,
  organization_id  int NOT NULL REFERENCES organizations(id),
  code             text NOT NULL,
  name             text NOT NULL,
  responsible      text,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS users (
  id               serial PRIMARY KEY,
  organization_id  int NOT NULL REFERENCES organizations(id),
  unit_id          int REFERENCES units(id),
  full_name        text NOT NULL,
  email            text NOT NULL UNIQUE,
  title            text,
  role             text NOT NULL CHECK (role IN ('ADMIN','DATA_ENTRY','AUDITOR','APPROVER')),
  password_hash    text NOT NULL,
  is_active        boolean NOT NULL DEFAULT true,
  last_login_at    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          serial PRIMARY KEY,
  user_id     int NOT NULL REFERENCES users(id),
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Birim bazında beyan yükümlülükleri ve eşik değerleri
CREATE TABLE IF NOT EXISTS obligations (
  id           serial PRIMARY KEY,
  unit_id      int NOT NULL REFERENCES units(id),
  category     text NOT NULL CHECK (category IN ('ENERGY','WATER','WASTE')),
  period_type  text NOT NULL DEFAULT 'MONTHLY' CHECK (period_type IN ('MONTHLY','QUARTERLY')),
  thresholds   jsonb NOT NULL DEFAULT '{}',
  UNIQUE (unit_id, category)
);

CREATE TABLE IF NOT EXISTS submissions (
  id               serial PRIMARY KEY,
  reference_no     text NOT NULL UNIQUE,
  organization_id  int NOT NULL REFERENCES organizations(id),
  unit_id          int NOT NULL REFERENCES units(id),
  category         text NOT NULL CHECK (category IN ('ENERGY','WATER','WASTE')),
  period           text NOT NULL,
  period_type      text NOT NULL CHECK (period_type IN ('MONTHLY','QUARTERLY')),
  status           text NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  data             jsonb NOT NULL DEFAULT '{}',
  notes            text,
  revision         int NOT NULL DEFAULT 1,
  due_date         date NOT NULL,
  created_by       int NOT NULL REFERENCES users(id),
  submitted_by     int REFERENCES users(id),
  submitted_at     timestamptz,
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (unit_id, category, period)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id                  serial PRIMARY KEY,
  organization_id     int NOT NULL REFERENCES organizations(id),
  name                text NOT NULL,
  tax_number          text,
  category            text NOT NULL,
  contact_name        text,
  contact_email       text,
  required_documents  jsonb NOT NULL DEFAULT '[]',
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence_files (
  id             serial PRIMARY KEY,
  submission_id  int REFERENCES submissions(id),
  supplier_id    int REFERENCES suppliers(id),
  document_type  text NOT NULL,
  original_name  text NOT NULL,
  mime_type      text,
  size_bytes     int NOT NULL,
  sha256         text NOT NULL,
  version        int NOT NULL,
  storage_key    text NOT NULL,
  valid_until    date,
  uploaded_by    int REFERENCES users(id),
  uploaded_via   text NOT NULL DEFAULT 'USER' CHECK (uploaded_via IN ('USER','SUPPLIER_LINK')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (submission_id IS NOT NULL OR supplier_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS approvals (
  id             serial PRIMARY KEY,
  submission_id  int NOT NULL REFERENCES submissions(id),
  revision       int NOT NULL,
  decision       text NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),
  reason_code    text,
  comment        text,
  decided_by     int NOT NULL REFERENCES users(id),
  decided_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supplier_links (
  id             serial PRIMARY KEY,
  supplier_id    int NOT NULL REFERENCES suppliers(id),
  token_hash     text NOT NULL UNIQUE,
  mode           text NOT NULL CHECK (mode IN ('VIEW','UPLOAD')),
  document_type  text,
  note           text,
  expires_at     timestamptz NOT NULL,
  used_at        timestamptz,
  revoked_at     timestamptz,
  access_count   int NOT NULL DEFAULT 0,
  created_by     int NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Değişmez denetim izi: her kayıt bir öncekinin özetini (hash) içerir.
CREATE TABLE IF NOT EXISTS audit_logs (
  id           integer PRIMARY KEY,          -- kesintisiz sıra numarası (kilit altında atanır)
  occurred_at  timestamptz NOT NULL,
  actor_id     int,
  actor_name   text NOT NULL,
  actor_role   text,
  action       text NOT NULL,
  entity_type  text NOT NULL,
  entity_id    text,
  summary      text NOT NULL,
  changes      jsonb NOT NULL DEFAULT '{}',
  ip           text,
  user_agent   text,
  prev_hash    text NOT NULL,
  hash         text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions (status);
CREATE INDEX IF NOT EXISTS idx_evidence_submission ON evidence_files (submission_id);

CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs tablosu yalnızca ekleme yapılabilir (append-only); kayıt değiştirilemez veya silinemez.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON audit_logs;
CREATE TRIGGER trg_audit_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
