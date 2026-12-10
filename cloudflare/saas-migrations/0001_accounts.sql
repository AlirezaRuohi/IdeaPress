CREATE TABLE saas_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  auth_epoch INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  last_login INTEGER
);
CREATE INDEX saas_accounts_created ON saas_accounts(created DESC, id DESC);

CREATE TABLE saas_sessions (
  hash TEXT PRIMARY KEY,
  account_id TEXT REFERENCES saas_accounts(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin')),
  expires INTEGER NOT NULL,
  CHECK ((role = 'admin' AND account_id IS NULL) OR (role = 'owner' AND account_id IS NOT NULL))
);
CREATE INDEX saas_sessions_account ON saas_sessions(account_id);
CREATE INDEX saas_sessions_expires ON saas_sessions(expires);

CREATE TABLE saas_domains (
  account_id TEXT NOT NULL REFERENCES saas_accounts(id) ON DELETE CASCADE,
  host TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created INTEGER NOT NULL,
  PRIMARY KEY(account_id, host)
);
CREATE INDEX saas_domains_status ON saas_domains(status, created DESC);

CREATE TABLE saas_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES saas_accounts(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL
);

CREATE TABLE saas_rate (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX saas_rate_expires ON saas_rate(expires);
