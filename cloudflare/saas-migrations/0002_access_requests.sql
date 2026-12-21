CREATE TABLE saas_access_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES saas_accounts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  company TEXT NOT NULL,
  site TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  use_case TEXT NOT NULL,
  created INTEGER NOT NULL,
  reviewed INTEGER,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX saas_access_requests_status ON saas_access_requests(status, created DESC);
CREATE INDEX saas_access_requests_account ON saas_access_requests(account_id, created DESC);
