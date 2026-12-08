-- DomainHome D1 schema.
-- Based on the v0.1 proposal, plus webauthn_challenges and fx_rates.
-- webauthn_challenges stores short-lived single-use passkey challenges.
-- fx_rates stores optional operator-entered reference rates (not market data).

PRAGMA foreign_keys=ON;

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE admins (id TEXT PRIMARY KEY, created_at TEXT NOT NULL);
CREATE TABLE credentials (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id),
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE recovery_codes (
  code_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id),
  used_at TEXT
);
CREATE TABLE webauthn_challenges (
  challenge TEXT PRIMARY KEY,
  admin_id TEXT,
  kind TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  ciphertext BLOB,
  nonce BLOB,
  key_version INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_success_at TEXT,
  next_sync_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE domains (
  id TEXT PRIMARY KEY,
  fqdn TEXT NOT NULL UNIQUE,
  unicode_name TEXT,
  suffix TEXT,
  active_connection_id TEXT REFERENCES connections(id),
  lifecycle TEXT NOT NULL DEFAULT 'held' CHECK(lifecycle IN ('active','development','held','for_sale','archived')),
  notes TEXT NOT NULL DEFAULT '',
  public_title TEXT,
  public_description TEXT,
  public_url TEXT,
  is_public INTEGER NOT NULL DEFAULT 0 CHECK(is_public IN (0,1)),
  public_order INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE observations (
  domain_id TEXT NOT NULL REFERENCES domains(id),
  connection_id TEXT NOT NULL REFERENCES connections(id),
  provider_id TEXT,
  registered_at TEXT,
  expires_at TEXT,
  expiry_date_only TEXT,
  auto_renew INTEGER,
  locked INTEGER,
  provider_status TEXT,
  nameservers_json TEXT,
  last_seen_at TEXT NOT NULL,
  missing_since TEXT,
  PRIMARY KEY(domain_id, connection_id)
);
CREATE TABLE prices (
  id TEXT PRIMARY KEY,
  domain_id TEXT NOT NULL REFERENCES domains(id),
  connection_id TEXT REFERENCES connections(id),
  operation TEXT NOT NULL CHECK(operation IN ('renew','acquire')),
  kind TEXT NOT NULL CHECK(kind IN ('actual','domain_quote','tld_list','manual')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
  currency TEXT NOT NULL,
  period_years INTEGER CHECK(period_years>0),
  observed_at TEXT NOT NULL,
  source TEXT NOT NULL,
  includes_tax INTEGER,
  includes_fees INTEGER
);
CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE domain_tags (
  domain_id TEXT REFERENCES domains(id),
  tag_id TEXT REFERENCES tags(id),
  PRIMARY KEY(domain_id, tag_id)
);
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  connection_id TEXT REFERENCES connections(id),
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  cursor TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_until TEXT,
  lease_owner TEXT,
  next_run_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  summary_json TEXT,
  error_code TEXT
);
CREATE TABLE staging (
  job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  fqdn TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  PRIMARY KEY(job_id, fqdn)
);
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  domain_id TEXT REFERENCES domains(id),
  connection_id TEXT REFERENCES connections(id),
  kind TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  domain_id TEXT REFERENCES domains(id),
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT,
  delivered_at TEXT
);
CREATE TABLE import_previews (
  id TEXT PRIMARY KEY,
  connection_id TEXT REFERENCES connections(id),
  payload_hash TEXT NOT NULL,
  normalized_json TEXT NOT NULL,
  revision_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  applied_at TEXT
);
CREATE TABLE fx_rates (
  id TEXT PRIMARY KEY,
  base_currency TEXT NOT NULL,
  quote_currency TEXT NOT NULL,
  rate_numerator INTEGER NOT NULL,
  rate_denominator INTEGER NOT NULL,
  observed_at TEXT NOT NULL,
  source TEXT NOT NULL
);

CREATE INDEX idx_jobs_due ON jobs(status, next_run_at);
CREATE INDEX idx_observations_exp ON observations(expires_at, expiry_date_only);
CREATE INDEX idx_prices_domain ON prices(domain_id, operation, observed_at);
CREATE INDEX idx_domains_public ON domains(is_public, public_order);
CREATE INDEX idx_events_date ON events(created_at);
