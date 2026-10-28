import type { Device, ChatMessage, ChatResponse, DiagnosticSession, TelemetrySnapshot } from "./types";
import { consumeChatStream, withAbort } from "./chat-stream";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `La API respondió con ${response.status}.`;
    try {
      const body = (await response.json()) as { error?: unknown; detail?: unknown };
      if (typeof body.error === "string") message = body.error;
      else if (typeof body.detail === "string") message = body.detail;
    } catch {
      // La respuesta no era JSON; conservamos el mensaje por defecto.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export function fetchDevices(): Promise<{ devices: Device[] }> {
  return request<{ devices: Device[] }>("/api/devices");
}

export function fetchTelemetry(deviceId: string): Promise<TelemetrySnapshot> {
  return request<TelemetrySnapshot>(`/api/telemetry?device_id=${encodeURIComponent(deviceId)}`);
}

export function runDiagnostic(deviceId: string): Promise<DiagnosticSession> {
  return request<DiagnosticSession>("/api/diagnose", { method: "POST", body: JSON.stringify({ device_id: deviceId }), signal: AbortSignal.timeout(150_000) });
}

export function askDiagnostic(
  diagnosticId: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<ChatResponse> {
  return request<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify({ diagnostic_id: diagnosticId, messages }),
    signal,
  });
}

export async function streamDiagnostic(
  diagnosticId: string, messages: ChatMessage[], onDelta: (text: string) => void, signal: AbortSignal,
): Promise<void> {
  async function receive() {
    const response = await fetch("/api/chat/stream", {
      method: "POST", cache: "no-store", signal,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ diagnostic_id: diagnosticId, messages }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: unknown; detail?: unknown } | null;
      throw new Error(typeof body?.error === "string" ? body.error : typeof body?.detail === "string" ? body.detail : `La API respondió con ${response.status}.`);
    }
    await consumeChatStream(response, (delta) => { if (!signal.aborted) onDelta(delta); }, signal);
  }
  await withAbort(receive(), signal);
}
