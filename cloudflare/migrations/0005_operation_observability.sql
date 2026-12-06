ALTER TABLE operations ADD COLUMN duration_ms REAL;
ALTER TABLE operations ADD COLUMN execution_engine TEXT;
CREATE INDEX IF NOT EXISTS operation_site_created ON operations(site_id,created DESC);
CREATE INDEX IF NOT EXISTS approval_grant_expiry ON approval_grants(expires);
