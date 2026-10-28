import { randomUUID } from "node:crypto";
import { ensureSchema, pool } from "@/lib/db";
import { analyzeTelemetry } from "@/lib/ai";
import { latestSnapshot } from "@/lib/telemetry";
import type { DiagnosticSession } from "@/lib/types";

export const maxDuration = 150;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const selected = await latestSnapshot(typeof body.device_id === "string" ? body.device_id : undefined);
    if (!selected) return Response.json({ error: "No hay telemetría reciente de ese equipo." }, { status: 404 });
    const report = await analyzeTelemetry(selected.snapshot);
    const session: DiagnosticSession = { ...report, diagnostic_id: randomUUID(), generated_at: new Date().toISOString(), snapshot: selected.snapshot };
    await ensureSchema();
    await pool.query("INSERT INTO diagnostic_sessions(diagnostic_id, device_id, generated_at, session) VALUES ($1::uuid, $2::uuid, $3, $4::jsonb)",
      [session.diagnostic_id, selected.deviceId, session.generated_at, JSON.stringify(session)]);
    return Response.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Specter diagnostic failed:", error instanceof Error ? error.name : "unknown");
    return Response.json({ error: "No se pudo generar el diagnóstico. Revisa OpenRouter y PostgreSQL." }, { status: 502 });
  }
}
