import { createSession, sessionCookie, signIn } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (email.length > 254 || password.length > 200) return Response.json({ error: "Credenciales no válidas." }, { status: 422 });
  try {
    const user = await signIn(email, password);
    if (!user) return Response.json({ error: "Correo o contraseña incorrectos." }, { status: 401 });
    const session = await createSession(user.user_id);
    return Response.json({ user }, { headers: { "Set-Cookie": sessionCookie(session.token, session.expiresAt), "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudo iniciar sesión." }, { status: 503 });
  }
}
