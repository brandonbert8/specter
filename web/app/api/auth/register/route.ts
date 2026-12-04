import { createAccount, createSession, sessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 200) {
    return Response.json({ error: "Ingresa un correo válido y una contraseña de al menos 12 caracteres." }, { status: 422 });
  }
  try {
    const user = await createAccount(email, password);
    const session = await createSession(user.user_id);
    return Response.json({ user }, { status: 201, headers: { "Set-Cookie": sessionCookie(session.token, session.expiresAt), "Cache-Control": "no-store" } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return Response.json({ error: "Ya existe una cuenta con ese correo." }, { status: 409 });
    console.error("Account registration failed.");
    return Response.json({ error: "No se pudo crear la cuenta." }, { status: 503 });
  }
}
