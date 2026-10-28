import { answerDiagnostic } from "@/lib/ai";
import { getChatContext } from "@/lib/chat-request";

export const maxDuration = 90;

export async function POST(request: Request) {
  const context = await getChatContext(await request.json().catch(() => null));
  if (context instanceof Response) return context;
  try {
    const message = await answerDiagnostic(context.session, context.messages);
    return Response.json({ diagnostic_id: context.session.diagnostic_id, message });
  } catch { return Response.json({ error: "No se pudo completar la respuesta de OpenRouter." }, { status: 502 }); }
}
