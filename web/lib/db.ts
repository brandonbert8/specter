import { Pool } from "pg";

const globalDb = globalThis as typeof globalThis & { specterPool?: Pool; specterSchema?: Promise<void> };

export const pool = globalDb.specterPool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
});
if (process.env.NODE_ENV !== "production") globalDb.specterPool = pool;

export async function ensureSchema() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no está configurada.");
  globalDb.specterSchema ??= pool.query(`
    CREATE TABLE IF NOT EXISTS devices (
      device_id UUID PRIMARY KEY, hostname TEXT NOT NULL, os TEXT NOT NULL,
      local_ip INET, first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS telemetry_snapshots (
      id BIGSERIAL PRIMARY KEY, device_id UUID NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
      collected_at TIMESTAMPTZ NOT NULL, snapshot JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS telemetry_device_time_idx ON telemetry_snapshots(device_id, collected_at DESC);
    CREATE TABLE IF NOT EXISTS diagnostic_sessions (
      diagnostic_id UUID PRIMARY KEY, device_id UUID NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
      generated_at TIMESTAMPTZ NOT NULL, session JSONB NOT NULL
    );
  `).then(() => undefined);
  return globalDb.specterSchema;
}
