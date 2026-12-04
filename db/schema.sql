CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  session_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS api_keys (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  encrypted_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS encrypted_key TEXT;

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  hostname TEXT NOT NULL,
  os TEXT NOT NULL,
  local_ip TEXT,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS devices_user_last_seen_idx ON devices(user_id, last_seen DESC);

CREATE TABLE IF NOT EXISTS telemetry_snapshots (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  collected_at TIMESTAMPTZ NOT NULL,
  snapshot JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS telemetry_device_time_idx ON telemetry_snapshots(device_id, collected_at DESC);

CREATE TABLE IF NOT EXISTS diagnostic_sessions (
  diagnostic_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  generated_at TIMESTAMPTZ NOT NULL,
  session JSONB NOT NULL
);
