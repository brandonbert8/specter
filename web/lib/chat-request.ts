import { ensureSchema, query } from "./db";
import type { ChatMessage, DiagnosticSession } from "./types";

export async function getChatContext(body: unknown, userId: string): Promise<{ session: DiagnosticSession; messages: ChatMessage[] } | Response> {
  if (!body || typeof body !== "object") return Response.json({ error: "Solicitud inválida." }, { status: 422 });
  const { diagnostic_id, messages } = body as { diagnostic_id?: unknown; messages?: unknown };
  if (typeof diagnostic_id !== "string" || !Array.isArray(messages) || messages.length < 1 || messages.length > 21 ||
      messages.some((m) => !m || typeof m.content !== "string" || !m.content.trim() || m.content.length > 4000 || !["user", "assistant"].includes(m.role)) ||
      messages[messages.length - 1]?.role !== "user" || messages.reduce((n, m) => n + m.content.length, 0) > 32000 ||
      messages.some((m, i) => m.role !== (i % 2 === 0 ? "user" : "assistant"))) {
    return Response.json({ error: "El historial de conversación no es válido." }, { status: 422 });
  }
  await ensureSchema();
  const result = await query<{ session: DiagnosticSession }>("SELECT session FROM diagnostic_sessions WHERE diagnostic_id = $1 AND user_id = $2", [diagnostic_id, userId]);
  const row = result.rows[0];
  if (!row) return Response.json({ error: "El diagnóstico ya no está disponible. Ejecuta otro." }, { status: 410 });
  return { session: row.session, messages: messages as ChatMessage[] };
}
