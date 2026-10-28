import { latestSnapshot } from "@/lib/telemetry";

export async function GET(request: Request) {
  try {
    const deviceId = new URL(request.url).searchParams.get("device_id") ?? undefined;
    const result = await latestSnapshot(deviceId);
    if (!result) return Response.json({ error: "No hay equipos con telemetría. Inicia Specter en el equipo." }, { status: 404 });
    return Response.json(result.snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "No se pudo consultar PostgreSQL." }, { status: 503 }); }
}
