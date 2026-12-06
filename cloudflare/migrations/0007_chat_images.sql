CREATE TABLE IF NOT EXISTS chat_image_chunks ( image_id TEXT NOT NULL, site_id TEXT NOT NULL REFERENCES sites(id), part INTEGER NOT NULL, ciphertext TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY (image_id, part) );
CREATE INDEX IF NOT EXISTS chat_image_expiry ON chat_image_chunks(expires);
