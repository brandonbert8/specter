import { listDevices } from "@/lib/telemetry";

export async function GET() {
  try { return Response.json({ devices: await listDevices() }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "No se pudo consultar PostgreSQL." }, { status: 503 }); }
}
