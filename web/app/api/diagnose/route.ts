import { randomUUID } from "node:crypto";
import { ensureSchema, query } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { analyzeTelemetry } from "@/lib/ai";
import { latestSnapshot } from "@/lib/telemetry";
import type { DiagnosticSession } from "@/lib/types";

export const maxDuration = 150;

export async function POST(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const selected = await latestSnapshot(user.user_id, typeof body.device_id === "string" ? body.device_id : undefined);
    if (!selected) return Response.json({ error: "No hay telemetría reciente de ese equipo." }, { status: 404 });
    const report = await analyzeTelemetry(selected.snapshot);
    const session: DiagnosticSession = { ...report, diagnostic_id: randomUUID(), generated_at: new Date().toISOString(), snapshot: selected.snapshot };
    await ensureSchema();
    await query("INSERT INTO diagnostic_sessions(diagnostic_id, user_id, device_id, generated_at, session) VALUES ($1, $2, $3, $4, $5)",
      [session.diagnostic_id, user.user_id, selected.deviceId, session.generated_at, session]);
    return Response.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Specter diagnostic failed.");
    return Response.json({ error: "No se pudo generar el diagnóstico. Revisa OpenRouter y PostgreSQL." }, { status: 502 });
  }
}
