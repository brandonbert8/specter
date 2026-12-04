import { getApiKeyUser } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const user = await getApiKeyUser(request);
    if (!user) return Response.json({ error: "Clave de Specter no válida." }, { status: 401 });
    return Response.json({ authenticated: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudo validar la sesión." }, { status: 503 });
  }
}
