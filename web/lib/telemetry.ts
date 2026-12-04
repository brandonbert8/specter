import { ensureSchema, query, withTransaction } from "./db";
import type { TelemetrySnapshot } from "./types";

export type Device = { device_id: string; hostname: string; os: string; local_ip: string | null; first_seen: string; last_seen: string; snapshot: TelemetrySnapshot | null };

export async function listDevices(userId: string): Promise<Device[]> {
  await ensureSchema();
  const { rows } = await query<Device & { snapshot: TelemetrySnapshot | null }>(`
    SELECT a.device_id, a.hostname, a.os, a.local_ip, a.first_seen, a.last_seen,
      (SELECT snapshot FROM telemetry_snapshots t WHERE t.device_id = a.device_id ORDER BY t.collected_at DESC LIMIT 1) AS snapshot
    FROM devices a WHERE a.user_id = $1 ORDER BY a.last_seen DESC
  `, [userId]);
  return rows;
}

export async function latestSnapshot(userId: string, deviceId?: string): Promise<{ deviceId: string; snapshot: TelemetrySnapshot } | null> {
  await ensureSchema();
  const params = deviceId ? [userId, deviceId] : [userId];
  const condition = deviceId ? "AND d.device_id = $2" : "";
  const { rows } = await query<{ device_id: string; snapshot: TelemetrySnapshot }>(`
    SELECT t.device_id, t.snapshot FROM telemetry_snapshots t JOIN devices d USING (device_id)
    WHERE d.user_id = $1 ${condition} ORDER BY t.collected_at DESC LIMIT 1
  `, params);
  const row = rows[0];
  return row ? { deviceId: row.device_id, snapshot: row.snapshot } : null;
}

export async function saveTelemetry(userId: string, payload: { device_id: string; hostname: string; os: string; local_ip?: string | null; snapshot: TelemetrySnapshot }) {
  await ensureSchema();
  await withTransaction(async (client) => {
    const device = await client.query(`INSERT INTO devices(device_id, user_id, hostname, os, local_ip, last_seen)
      VALUES ($1, $2, $3, $4, $5, now()) ON CONFLICT(device_id) DO UPDATE
      SET hostname = EXCLUDED.hostname, os = EXCLUDED.os, local_ip = EXCLUDED.local_ip, last_seen = now()
      WHERE devices.user_id = EXCLUDED.user_id RETURNING device_id`,
    [payload.device_id, userId, payload.hostname, payload.os, payload.local_ip || null]);
    if (device.rowCount !== 1) throw new Error("Device belongs to a different account.");
    await client.query("INSERT INTO telemetry_snapshots(device_id, collected_at, snapshot) VALUES ($1, $2, $3)",
      [payload.device_id, payload.snapshot.collected_at, payload.snapshot]);
  });
}
