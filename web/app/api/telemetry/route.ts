import { getSessionUser } from "@/lib/auth";
import { latestSnapshot } from "@/lib/telemetry";

export async function GET(request: Request) {
  try {
    const deviceId = new URL(request.url).searchParams.get("device_id") ?? undefined;
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
    const result = await latestSnapshot(user.user_id, deviceId);
    if (!result) return Response.json({ error: "No hay equipos con telemetría. Inicia Specter en el equipo." }, { status: 404 });
    return Response.json(result.snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "No se pudo consultar PostgreSQL." }, { status: 503 }); }
}
