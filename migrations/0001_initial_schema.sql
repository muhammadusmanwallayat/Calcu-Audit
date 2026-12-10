-- CalcuAudit Initial Relational Schema for Cloudflare D1 (SQLite)
-- Covers all core platform entities with strict foreign keys & indexes.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  photo_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_currency TEXT NOT NULL DEFAULT 'USD',
  theme_preference TEXT NOT NULL DEFAULT 'light',
  jurisdiction TEXT,
  license_number TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  default_currency TEXT NOT NULL DEFAULT 'USD',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organisation_members (
  organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Owner', 'Partner', 'Manager', 'Preparer', 'Reviewer', 'Read-only')),
  invited_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (organisation_id, user_id)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organisation_id TEXT REFERENCES organisations(id),
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('Free', 'Pro', 'Professional', 'Enterprise')) DEFAULT 'Free',
  status TEXT NOT NULL CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')) DEFAULT 'active',
  provider TEXT,
  provider_customer_id TEXT,
  current_period_end TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS saved_calculations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  calculator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  inputs_json TEXT NOT NULL,
  outputs_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_saved_calc_user ON saved_calculations(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS calculation_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  calculator_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  executed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organisation_id TEXT REFERENCES organisations(id),
  entity_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_datasets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES financial_projects(id) ON DELETE CASCADE,
  period_label TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_analyses (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES financial_datasets(id) ON DELETE CASCADE,
  ratios_json TEXT NOT NULL,
  recommendations_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  engagement_id TEXT,
  report_type TEXT NOT NULL,
  title TEXT NOT NULL,
  currency TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'Draft — Unreviewed',
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_clients (
  id TEXT PRIMARY KEY,
  organisation_id TEXT REFERENCES organisations(id),
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  registration_number TEXT,
  industry TEXT,
  country TEXT,
  default_currency TEXT NOT NULL DEFAULT 'USD',
  accounting_framework TEXT NOT NULL DEFAULT 'IFRS',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_engagements (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES audit_clients(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  reference TEXT NOT NULL UNIQUE,
  reporting_period_end TEXT NOT NULL,
  engagement_type TEXT NOT NULL,
  reporting_currency TEXT NOT NULL DEFAULT 'USD',
  accounting_framework TEXT NOT NULL,
  auditing_standards TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  manager_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Planning', 'Fieldwork', 'Review', 'Completed')) DEFAULT 'Planning',
  materiality_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS engagement_members (
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Owner', 'Partner', 'Manager', 'Preparer', 'Reviewer', 'Read-only')),
  PRIMARY KEY (engagement_id, user_id)
);

CREATE TABLE IF NOT EXISTS audit_documents (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  file_name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  r2_object_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'Uploaded',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS extracted_records (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES audit_documents(id) ON DELETE CASCADE,
  field_label TEXT NOT NULL,
  page_or_sheet TEXT,
  cell_or_row TEXT,
  original_text TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  currency TEXT NOT NULL,
  extraction_method TEXT NOT NULL,
  confidence REAL NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'Pending',
  verified_by TEXT REFERENCES users(id),
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS trial_balances (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  fs_category TEXT NOT NULL,
  debit_cents INTEGER NOT NULL DEFAULT 0,
  credit_cents INTEGER NOT NULL DEFAULT 0,
  prior_net_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS general_ledger_entries (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  posting_date TEXT NOT NULL,
  account_code TEXT NOT NULL,
  counter_account TEXT,
  description TEXT,
  amount_cents INTEGER NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('Debit', 'Credit')),
  posted_by TEXT,
  is_manual INTEGER NOT NULL DEFAULT 0,
  is_post_close INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lead_schedules (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  section_code TEXT NOT NULL,
  title TEXT NOT NULL,
  balance_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS working_papers (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  ref_code TEXT NOT NULL,
  title TEXT NOT NULL,
  isa_ref TEXT NOT NULL,
  preparer_uid TEXT NOT NULL REFERENCES users(id),
  reviewer_uid TEXT REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Ready for Review', 'Reviewed & Approved')) DEFAULT 'Draft',
  conclusion TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_procedures (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  working_paper_id TEXT REFERENCES working_papers(id),
  description TEXT NOT NULL,
  completed_by TEXT REFERENCES users(id),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_findings (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES audit_engagements(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  risk_classification TEXT NOT NULL CHECK (risk_classification IN ('High', 'Medium', 'Low')),
  root_cause TEXT NOT NULL,
  financial_impact_cents INTEGER NOT NULL DEFAULT 0,
  management_response TEXT,
  status TEXT NOT NULL CHECK (status IN ('Open', 'Management Responded', 'Adjusted / Resolved')) DEFAULT 'Open',
  evidence_ref TEXT
);

CREATE TABLE IF NOT EXISTS proposed_adjustments (
  id TEXT PRIMARY KEY,
  finding_id TEXT NOT NULL REFERENCES audit_findings(id) ON DELETE CASCADE,
  debit_account TEXT NOT NULL,
  credit_account TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  accepted_by_management INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS review_notes (
  id TEXT PRIMARY KEY,
  working_paper_id TEXT NOT NULL REFERENCES working_papers(id) ON DELETE CASCADE,
  author_uid TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  engagement_id TEXT,
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_events_time ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
