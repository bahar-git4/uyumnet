export type Role = 'ADMIN' | 'DATA_ENTRY' | 'AUDITOR' | 'APPROVER';
export type Status = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type Category = 'ENERGY' | 'WATER' | 'WASTE';

export interface User {
  id: number;
  full_name: string;
  email: string;
  title: string | null;
  role: Role;
  role_label: string;
  unit_id: number | null;
  unit_name: string | null;
  organization_id: number;
  organization_name: string;
}

export interface Field {
  key: string;
  label: string;
  unit: string;
}

export interface CategoryDef {
  label: string;
  fields: Field[];
  requiredDocuments: string[];
}

export interface Meta {
  roles: Record<Role, string>;
  statuses: Record<Status, string>;
  categories: Record<Category, CategoryDef>;
  otherDocument: string;
  rejectionReasons: Record<string, string>;
  supplierDocuments: string[];
  emissionFactors: Record<string, number>;
}

export interface Breach {
  field: string;
  label: string;
  unit: string;
  value: number;
  limit: number;
  exceedPct: number;
}

export interface Evidence {
  id: number;
  document_type: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  version: number;
  created_at: string;
  uploaded_via: 'USER' | 'SUPPLIER_LINK';
  uploaded_by_name: string | null;
}

export interface Approval {
  id: number;
  revision: number;
  decision: 'APPROVED' | 'REJECTED';
  reason_code: string | null;
  comment: string | null;
  decided_by_name: string;
  decided_at: string;
}

export interface Submission {
  id: number;
  reference_no: string;
  unit_id: number;
  unit_name: string;
  unit_code: string;
  category: Category;
  category_label: string;
  period: string;
  period_label: string;
  status: Status;
  status_label: string;
  data: Record<string, number>;
  notes: string | null;
  revision: number;
  due_date: string;
  created_by: number;
  created_by_name: string;
  submitted_by: number | null;
  submitted_by_name?: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  updated_at: string;
  metrics: Record<string, number>;
  breaches: Breach[];
  missing_documents: string[];
  evidence_count: number;
  thresholds?: Record<string, number>;
  evidence?: Evidence[];
  approvals?: Approval[];
}

export interface AuditEntry {
  id: number;
  occurred_at: string;
  actor_id: number | null;
  actor_name: string;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  changes: Record<string, unknown>;
  ip: string | null;
  user_agent: string | null;
  prev_hash: string;
  hash: string;
}

export interface Risk {
  code: 'LOW' | 'MEDIUM' | 'HIGH';
  label: string;
}

export interface Alert {
  severity: 'critical' | 'high' | 'medium' | 'low';
  type: 'OVERDUE' | 'THRESHOLD' | 'MISSING_EVIDENCE' | 'SUPPLIER';
  unit: string;
  title: string;
  message: string;
  submissionId?: number | null;
  supplierId?: number;
}

export interface UnitScore {
  unit_id: number;
  unit_code: string;
  unit_name: string;
  responsible: string | null;
  overdue: number;
  breaches: number;
  missing_evidence: number;
  rejected: number;
  pending: number;
  score: number;
  risk: Risk;
}

export interface Dashboard {
  generated_at: string;
  periods: { period: string; label: string }[];
  scores: { overall: number; internal: number; supplier: number; risk: Risk };
  kpis: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    drafts: number;
    overdue: number;
    breaches: number;
    co2e_ytd: number;
    water_ytd: number;
    waste_ytd: number;
  };
  units: UnitScore[];
  suppliers: { id: number; name: string; category: string; score: number; risk: Risk }[];
  alerts: Alert[];
  trend: { period: string; label: string; co2e_t: number; water_m3: number; waste_kg: number }[];
}

export type DocStatus = 'VALID' | 'EXPIRING' | 'EXPIRED' | 'MISSING';

export interface Supplier {
  id: number;
  name: string;
  tax_number: string | null;
  category: string;
  contact_name: string | null;
  contact_email: string | null;
  required_documents: string[];
  score: number;
  risk: Risk;
  documents: {
    document_type: string;
    status: DocStatus;
    document: { id: number; valid_until: string | null; version: number; created_at: string; sha256: string; uploaded_via: string } | null;
  }[];
  history?: (Evidence & { valid_until: string | null })[];
  links?: {
    id: number;
    mode: 'VIEW' | 'UPLOAD';
    document_type: string | null;
    note: string | null;
    expires_at: string;
    used_at: string | null;
    revoked_at: string | null;
    access_count: number;
    created_at: string;
    created_by_name: string;
  }[];
}

export interface Unit {
  id: number;
  code: string;
  name: string;
  responsible: string | null;
  is_active: boolean;
  user_count: number;
  obligations: { category: Category; thresholds: Record<string, number> }[];
}

export interface ManagedUser {
  id: number;
  full_name: string;
  email: string;
  title: string | null;
  role: Role;
  role_label: string;
  unit_id: number | null;
  unit_name: string | null;
  is_active: boolean;
  last_login_at: string | null;
}
