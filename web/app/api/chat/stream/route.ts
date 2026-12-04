import { streamDiagnostic } from "@/lib/ai";
import { getChatContext } from "@/lib/chat-request";
import { getSessionUser } from "@/lib/auth";

export const maxDuration = 90;

function event(type: string, data: unknown) { return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; }

export async function POST(request: Request) {
  const user = await getSessionUser(request).catch(() => null);
  if (!user) return Response.json({ error: "Inicia sesión." }, { status: 401 });
  const context = await getChatContext(await request.json().catch(() => null), user.user_id);
  if (context instanceof Response) return context;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(event("status", { status: "waiting" })));
      try {
        const response = await streamDiagnostic(context.session, context.messages);
        for await (const chunk of response) {
          const content = chunk.choices?.[0]?.delta?.content;
          if (typeof content === "string" && content) controller.enqueue(encoder.encode(event("delta", { content })));
        }
        controller.enqueue(encoder.encode(event("done", { diagnostic_id: context.session.diagnostic_id })));
      } catch {
        controller.enqueue(encoder.encode(event("error", { message: "No se pudo completar la respuesta de OpenRouter.", status: 502 })));
      } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
