CREATE TABLE IF NOT EXISTS connection_intents(id TEXT PRIMARY KEY,slot TEXT UNIQUE NOT NULL,actor TEXT NOT NULL,site_url TEXT NOT NULL,access TEXT NOT NULL,state_hash TEXT NOT NULL,state_box TEXT NOT NULL,status TEXT NOT NULL,phase TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,expires INTEGER NOT NULL,token_hash TEXT,candidate_box TEXT,site_id TEXT,error_code TEXT);
CREATE INDEX IF NOT EXISTS connection_recent ON connection_intents(created DESC);
CREATE TABLE IF NOT EXISTS connection_events(id INTEGER PRIMARY KEY AUTOINCREMENT,connection_id TEXT NOT NULL,event TEXT NOT NULL,at INTEGER NOT NULL,code TEXT);
CREATE INDEX IF NOT EXISTS connection_event_time ON connection_events(at);
CREATE UNIQUE INDEX IF NOT EXISTS connection_event_once ON connection_events(connection_id,event);
