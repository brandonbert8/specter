import { saveTelemetry } from "@/lib/telemetry";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (typeof body.device_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.device_id) ||
        typeof body.hostname !== "string" || body.hostname.length > 255 || typeof body.os !== "string" ||
        !body.snapshot || typeof body.snapshot !== "object" || typeof body.snapshot.collected_at !== "string" ||
        !Number.isFinite(body.snapshot.cpu_percent) || !Number.isFinite(body.snapshot.ram_used_percent)) {
      return Response.json({ error: "Formato de telemetría inválido." }, { status: 422 });
    }
    await saveTelemetry(body);
    return Response.json({ accepted: true }, { status: 202 });
  } catch {
    return Response.json({ error: "No se pudo guardar la telemetría." }, { status: 503 });
  }
}
