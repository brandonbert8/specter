import { createApiKey, getApiKeyStatus, getSessionUser, revokeApiKey } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
    return Response.json({ apiKey: await getApiKeyStatus(user.user_id) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudo consultar la clave de API." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión para generar una clave." }, { status: 401 });
    const created = await createApiKey(user.user_id);
    if (!created) return Response.json({ error: "Ya tienes una clave activa. No necesitas generar otra." }, { status: 409 });
    return Response.json({ key: created.token, createdAt: created.createdAt }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudo generar la clave." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
    await revokeApiKey(user.user_id);
    return Response.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudo revocar la clave." }, { status: 503 });
  }
}
