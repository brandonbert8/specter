import { ensureSchema, pool } from "./db";
import type { TelemetrySnapshot } from "./types";

export type Device = { device_id: string; hostname: string; os: string; local_ip: string | null; first_seen: string; last_seen: string; snapshot: TelemetrySnapshot | null };

export async function listDevices(): Promise<Device[]> {
  await ensureSchema();
  const { rows } = await pool.query(`
    SELECT a.device_id, a.hostname, a.os, a.local_ip::text AS local_ip, a.first_seen, a.last_seen, t.snapshot
    FROM devices a LEFT JOIN LATERAL (
      SELECT snapshot FROM telemetry_snapshots WHERE device_id = a.device_id ORDER BY collected_at DESC LIMIT 1
    ) t ON true ORDER BY a.last_seen DESC
  `);
  return rows;
}

export async function latestSnapshot(deviceId?: string): Promise<{ deviceId: string; snapshot: TelemetrySnapshot } | null> {
  await ensureSchema();
  const { rows } = await pool.query(
    `SELECT device_id, snapshot FROM telemetry_snapshots ${deviceId ? "WHERE device_id = $1::uuid" : ""} ORDER BY collected_at DESC LIMIT 1`,
    deviceId ? [deviceId] : [],
  );
  return rows[0] ? { deviceId: rows[0].device_id, snapshot: rows[0].snapshot } : null;
}

export async function saveTelemetry(payload: { device_id: string; hostname: string; os: string; local_ip?: string | null; snapshot: TelemetrySnapshot }) {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO devices(device_id, hostname, os, local_ip, last_seen)
      VALUES ($1::uuid, $2, $3, $4, NOW()) ON CONFLICT(device_id) DO UPDATE
      SET hostname = EXCLUDED.hostname, os = EXCLUDED.os, local_ip = EXCLUDED.local_ip, last_seen = NOW()`,
    [payload.device_id, payload.hostname, payload.os, payload.local_ip || null]);
    await client.query("INSERT INTO telemetry_snapshots(device_id, collected_at, snapshot) VALUES ($1::uuid, $2, $3::jsonb)",
      [payload.device_id, payload.snapshot.collected_at, JSON.stringify(payload.snapshot)]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
