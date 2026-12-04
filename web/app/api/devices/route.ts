import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listDevices } from "@/lib/telemetry";

export async function GET(request: Request) {
  try {
    await connection();
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
    return Response.json({ devices: await listDevices(user.user_id) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "No se pudo consultar PostgreSQL." }, { status: 503 }); }
}
