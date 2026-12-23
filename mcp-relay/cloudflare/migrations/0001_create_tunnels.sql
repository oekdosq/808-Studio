CREATE TABLE IF NOT EXISTS tunnels (
  key TEXT PRIMARY KEY,
  tunnel_url TEXT NOT NULL,
  token TEXT,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tunnels_expires_at ON tunnels(expires_at);
