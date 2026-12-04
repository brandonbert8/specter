import { getApiKeyUser } from "@/lib/auth";
import { saveTelemetry } from "@/lib/telemetry";

export async function POST(request: Request) {
  const user = await getApiKeyUser(request).catch(() => null);
  if (!user) return Response.json({ error: "Clave de Specter no válida." }, { status: 401 });
  try {
    const body = await request.json();
    if (typeof body.device_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.device_id) ||
        typeof body.hostname !== "string" || body.hostname.length > 255 || typeof body.os !== "string" ||
        !body.snapshot || typeof body.snapshot !== "object" || typeof body.snapshot.collected_at !== "string" ||
        !Number.isFinite(body.snapshot.cpu_percent) || !Number.isFinite(body.snapshot.ram_used_percent)) {
      return Response.json({ error: "Formato de telemetría inválido." }, { status: 422 });
    }
    await saveTelemetry(user.user_id, body);
    return Response.json({ accepted: true }, { status: 202 });
  } catch {
    console.error("No se pudo guardar la telemetría.");
    return Response.json({ error: "No se pudo guardar la telemetría." }, { status: 503 });
  }
}
