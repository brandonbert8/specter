"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchDevices, fetchTelemetry, runDiagnostic } from "@/lib/api";
import type { Device, DiagnosticSession, TelemetrySnapshot } from "@/lib/types";
import { formatPercent } from "@/lib/format";
import { DiagnosticPanel } from "./diagnostic-panel";
import { DiagnosticChat } from "./diagnostic-chat";
import { MetricCard } from "./metric-card";
import { ProcessTable } from "./process-table";
import { SpecterMark, Spinner } from "./specter-mark";

const REFRESH_INTERVAL_MS = 10_000;

export function Dashboard({ onAccountClick, userEmail }: { onAccountClick?: () => void; userEmail?: string }) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [report, setReport] = useState<DiagnosticSession | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [isChatBusy, setIsChatBusy] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState<{ created_at: string; key: string | null } | null>(null);
  const [createdApiKey, setCreatedApiKey] = useState("");
  const [apiKeyError, setApiKeyError] = useState("");
  const [apiKeyBusy, setApiKeyBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [view, setView] = useState<"system" | "devices" | "assistant" | "keys">("system");
  const collecting = useRef(false);
  const diagnosing = useRef(false);

  const loadTelemetry = useCallback(async () => {
    if (collecting.current) return;
    collecting.current = true;
    try {
      let deviceId = selectedDeviceId;
      const { devices: connectedDevices } = await fetchDevices();
      setDevices(connectedDevices);
      if (!deviceId || !connectedDevices.some((device) => device.device_id === deviceId)) {
        deviceId = connectedDevices[0]?.device_id ?? "";
        setSelectedDeviceId(deviceId);
      }
      if (!deviceId) throw new Error("No hay equipos conectados.");
      const snapshot = await fetchTelemetry(deviceId);
      setTelemetry(snapshot);
      setTelemetryError(null);
      setUpdatedAt(new Date(snapshot.collected_at));
    } catch {
      setTelemetryError("No hay equipos con telemetría. Inicia Specter en una PC para recibir telemetría.");
    } finally {
      collecting.current = false;
      setIsRefreshing(false);
    }
  }, [selectedDeviceId]);

  const handleRefresh = useCallback(() => { setIsRefreshing(true); void loadTelemetry(); }, [loadTelemetry]);

  useEffect(() => {
    const initial = setTimeout(() => void loadTelemetry(), 0);
    const interval = setInterval(() => { if (document.visibilityState === "visible") void loadTelemetry(); }, REFRESH_INTERVAL_MS);
    return () => { clearTimeout(initial); clearInterval(interval); };
  }, [loadTelemetry]);

  const handleDiagnose = useCallback(async () => {
    if (diagnosing.current || isChatBusy) return;
    diagnosing.current = true;
    setIsDiagnosing(true);
    setReportError(null);
    setView("assistant");
    try {
      const nextReport = await runDiagnostic(selectedDeviceId);
      setReport(nextReport);
      void loadTelemetry();
    } catch (error) {
      setReportError(error instanceof Error && error.name === "TimeoutError" ? "El diagnóstico tardó demasiado. Puedes reintentar."
        : error instanceof Error ? error.message : "El motor no devolvió una respuesta válida.");
    } finally {
      diagnosing.current = false;
      setIsDiagnosing(false);
    }
  }, [loadTelemetry, isChatBusy, selectedDeviceId]);

  const loadApiKeyStatus = useCallback(async () => {
    setApiKeyBusy(true);
    setApiKeyError("");
    try {
      const response = await fetch("/api/auth/key", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No se pudo consultar el estado de la clave.");
      setApiKeyStatus(data.apiKey ?? null);
      setCreatedApiKey(data.apiKey?.key ?? "");
    } catch (error) {
      setApiKeyError(error instanceof Error ? error.message : "No se pudo consultar la clave.");
    } finally { setApiKeyBusy(false); }
  }, []);

  useEffect(() => {
    if (view === "keys") void loadApiKeyStatus();
  }, [view, loadApiKeyStatus]);

  async function createApiKey() {
    setApiKeyBusy(true); setApiKeyError("");
    try {
      const response = await fetch("/api/auth/key", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No se pudo crear la clave.");
      setCreatedApiKey(data.key);
      setApiKeyStatus({ created_at: data.createdAt, key: data.key });
    } catch (error) {
      setApiKeyError(error instanceof Error ? error.message : "No se pudo crear la clave.");
      void loadApiKeyStatus();
    } finally { setApiKeyBusy(false); }
  }

  async function deleteApiKey() {
    setApiKeyBusy(true); setApiKeyError("");
    try {
      const response = await fetch("/api/auth/key", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No se pudo revocar la clave.");
      setApiKeyStatus(null); setCreatedApiKey(""); setConfirmRevoke(false);
    } catch (error) {
      setApiKeyError(error instanceof Error ? error.message : "No se pudo revocar la clave.");
    } finally { setApiKeyBusy(false); }
  }

  const selectedDevice = devices.find((device) => device.device_id === selectedDeviceId);
  const deviceOnline = !!selectedDevice && Date.now() - new Date(selectedDevice.last_seen).getTime() < 120_000;
  const connected = !!telemetry && !telemetryError && deviceOnline;
  const canDiagnose = !!telemetry && connected && !isDiagnosing && !isChatBusy;
  const onlineDevices = devices.filter((device) => Date.now() - new Date(device.last_seen).getTime() < 120_000).length;

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#f5f7f6] text-zinc-900 dark:bg-[#090c0a] dark:text-zinc-100">
      <header className="z-20 shrink-0 border-b border-black/[.07] bg-white dark:border-white/[.08] dark:bg-[#101311]">
        <div className="flex min-h-16 items-center gap-3 px-3 sm:px-5 lg:px-7">
          <div className="flex shrink-0 items-center gap-2.5"><SpecterMark className="size-8" /><span className="hidden text-sm font-semibold tracking-tight sm:block">Specter</span></div>
          <nav aria-label="Navegacion del workspace" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1">
            {([['system', 'Resumen', 'OV'], ['devices', 'Equipos', 'PC'], ['assistant', 'Asistente', 'IA'], ['keys', 'API keys', 'KEY']] as const).map(([tab, label, icon]) => <button key={tab} type="button" onClick={() => setView(tab)} aria-current={view === tab ? "page" : undefined} className={`flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${view === tab ? "bg-emerald-500/[.09] text-emerald-800 dark:text-emerald-300" : "text-zinc-500 hover:bg-black/[.04] dark:hover:bg-white/[.05]"}`}><span className="hidden text-[9px] font-semibold tracking-wide opacity-60 sm:inline">{icon}</span>{label}</button>)}
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span role="status" className="hidden items-center gap-1.5 rounded-full border border-black/[.07] px-2.5 py-1.5 text-[10px] text-zinc-500 md:flex dark:border-white/[.08]"><span className={`size-1.5 rounded-full ${connected ? "bg-emerald-500" : telemetryError || selectedDevice ? "bg-red-500" : "bg-amber-500 motion-safe:animate-pulse"}`} />{connected ? "Sistema activo" : "Sin se?al"}</span>
            <button type="button" onClick={onAccountClick} title={userEmail || "Cuenta"} aria-label="Abrir cuenta" className="grid size-8 place-items-center rounded-full border border-black/[.08] bg-white text-[10px] font-semibold text-zinc-600 dark:border-white/[.1] dark:bg-white/[.05] dark:text-zinc-300">{userEmail?.slice(0, 1).toUpperCase() || "S"}</button>
            {view !== "keys" ? <button type="button" onClick={() => void handleDiagnose()} disabled={!canDiagnose} className="primary-button px-2.5 text-[10px] sm:px-3 sm:text-xs" title={isChatBusy ? "Espera o det?n la respuesta antes de iniciar otro diagn?stico" : undefined}>{isDiagnosing ? <Spinner /> : <span aria-hidden>+</span>}<span className="hidden sm:inline">{isDiagnosing ? "Analizando..." : report ? "Nuevo diagn?stico" : "Diagnosticar"}</span></button> : null}
          </div>
        </div>
      </header>

      {view !== "keys" ? <section aria-label="Resumen de equipos" className="mx-auto grid w-full max-w-[1680px] shrink-0 grid-cols-3 gap-2 px-3 pb-1 pt-3 sm:gap-3 sm:px-5 sm:pt-4 lg:px-6">
        <div className="rounded-xl border border-black/[.06] bg-white px-3 py-2.5 dark:border-white/[.08] dark:bg-[#101311] sm:px-4"><p className="text-[9px] font-medium text-zinc-400 sm:text-[10px]">Equipos registrados</p><p className="mt-1 text-lg font-semibold tracking-tight sm:text-xl">{devices.length}<span className="ml-1 text-[10px] font-normal text-zinc-400">PCs</span></p></div>
        <div className="rounded-xl border border-black/[.06] bg-white px-3 py-2.5 dark:border-white/[.08] dark:bg-[#101311] sm:px-4"><p className="text-[9px] font-medium text-zinc-400 sm:text-[10px]">En linea</p><p className="mt-1 flex items-center gap-2 text-lg font-semibold tracking-tight sm:text-xl"><span className="size-2 rounded-full bg-emerald-500" />{onlineDevices}<span className="text-[10px] font-normal text-zinc-400">activos</span></p></div>
        <div className="rounded-xl border border-black/[.06] bg-white px-3 py-2.5 dark:border-white/[.08] dark:bg-[#101311] sm:px-4"><p className="text-[9px] font-medium text-zinc-400 sm:text-[10px]">Ultima captura</p><p className="mt-1 truncate text-xs font-semibold tracking-tight sm:text-sm">{updatedAt ? updatedAt.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "Esperando senal"}</p></div>
      </section> : null}

      {view === "keys" ? <main className="min-h-0 flex-1 overflow-y-auto px-4 py-7 sm:px-7 lg:px-10">
        <section aria-labelledby="keys-title" className="mx-auto max-w-4xl">
          <div className="mb-6"><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-400">Desarrolladores</p><h1 id="keys-title" className="mt-2 text-2xl font-semibold tracking-tight">API keys</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-500">Conecta tus equipos a esta cuenta. La clave activa permanece guardada en PostgreSQL y no caduca automaticamente.</p></div>
          {apiKeyError ? <p role="alert" className="mb-4 rounded-lg border border-red-500/20 bg-red-500/[.05] p-3 text-xs text-red-600">{apiKeyError}</p> : null}
          {apiKeyBusy && !apiKeyStatus ? <div role="status" className="rounded-2xl border border-black/[.08] bg-white p-6 text-sm text-zinc-500 dark:border-white/[.08] dark:bg-[#101311]">Consultando la clave activa...</div> : apiKeyStatus ? <div className="overflow-hidden rounded-2xl border border-black/[.08] bg-white shadow-sm dark:border-white/[.08] dark:bg-[#101311]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[.06] px-5 py-4 dark:border-white/[.08] sm:px-6"><div><h2 className="text-sm font-semibold">Clave de cuenta</h2><p className="mt-1 text-[11px] text-zinc-500">Una clave activa vinculada a tu cuenta</p></div><span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/[.09] px-3 py-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-500" />Activa</span></div>
            <div className="space-y-5 p-5 sm:p-6"><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl border border-black/[.06] p-4 dark:border-white/[.08]"><p className="text-[10px] font-medium text-zinc-400">Creada</p><p className="mt-1 text-sm font-medium">{new Date(apiKeyStatus.created_at).toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric" })}</p></div><div className="rounded-xl border border-black/[.06] p-4 dark:border-white/[.08]"><p className="text-[10px] font-medium text-zinc-400">Estado</p><p className="mt-1 text-sm font-medium">Persistente / sin caducidad</p></div></div>
              <div className="rounded-xl bg-zinc-50 p-4 dark:bg-white/[.035]"><p className="text-xs font-semibold">No hace falta regenerarla</p><p className="mt-1 text-xs leading-relaxed text-zinc-500">La base de datos conserva la clave cifrada para que puedas volver a copiarla al conectar otra PC. El CLI tambien la guarda localmente para los siguientes inicios. No hace falta generar otra.</p></div>
              {createdApiKey ? <div className="rounded-xl border border-amber-500/30 bg-amber-500/[.06] p-4"><p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Esta es tu clave activa. Puedes volver a copiar la misma desde aqui cuando conectes otra PC.</p><code className="mt-3 block break-all rounded-lg bg-black/[.05] p-3 text-xs dark:bg-white/[.06]">{createdApiKey}</code><p className="mt-3 text-xs text-zinc-500">Inicia el CLI con: <code className="text-zinc-700 dark:text-zinc-300">specter.exe --key {createdApiKey}</code></p><button type="button" onClick={() => void navigator.clipboard.writeText(createdApiKey)} className="secondary-button mt-3">Copiar clave</button></div> : <p className="text-xs leading-relaxed text-zinc-500">Esta clave viene de un formato anterior y no se puede mostrar. Reemplazala para poder copiarla desde el panel.</p>}
              {confirmRevoke ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/[.04] p-4"><p className="text-xs text-red-700 dark:text-red-300">Revocar desconectara los CLI que usan esta clave.</p><div className="flex gap-2"><button type="button" onClick={() => setConfirmRevoke(false)} className="secondary-button">Cancelar</button><button type="button" onClick={() => void deleteApiKey()} disabled={apiKeyBusy} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{apiKeyBusy ? "Revocando..." : "Confirmar revocacion"}</button></div></div> : <button type="button" onClick={() => setConfirmRevoke(true)} className="text-xs font-medium text-red-600 underline underline-offset-4">Revocar clave</button>}
            </div>
          </div> : <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.08] dark:bg-[#101311] sm:p-8"><div className="grid size-11 place-items-center rounded-xl bg-emerald-500/[.1] text-sm font-semibold text-emerald-700 dark:text-emerald-300">API</div><h2 className="mt-4 text-lg font-semibold">Crea tu clave de cuenta</h2><p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-500">Se crea una sola vez, queda activa sin fecha de caducidad y se conserva en la base de datos. No necesitas crearla de nuevo al cerrar sesion o reiniciar el CLI.</p><button type="button" onClick={() => void createApiKey()} disabled={apiKeyBusy} className="primary-button mt-5">{apiKeyBusy ? "Creando clave..." : "Crear API key"}</button></div>}
        </section>
      </main> : <main className="mx-auto grid min-h-0 w-full max-w-[1680px] flex-1 gap-5 p-3 sm:p-5 lg:grid-cols-[minmax(350px,.9fr)_minmax(0,1.1fr)] lg:gap-6 lg:p-6">
        <section aria-label="Telemetría y reporte" className={`${view === 'system' || view === 'devices' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col lg:flex`}>
          <div className="mb-4 flex shrink-0 items-center justify-between gap-3 px-1">
            <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-zinc-400">Tus equipos, en contexto</p><h1 className="mt-1 text-lg font-semibold tracking-tight">Estado del sistema</h1></div>
            <button type="button" aria-label="Actualizar telemetría" onClick={handleRefresh} disabled={isRefreshing} className="secondary-button">{isRefreshing ? <Spinner className="size-3.5" /> : <span aria-hidden>↻</span>}Actualizar</button>
          </div>
          <div className="system-scroll min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
            {telemetryError ? <div role="alert" className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-4 text-xs leading-relaxed text-amber-800 dark:text-amber-300">{telemetryError}<button type="button" onClick={handleRefresh} className="ml-2 font-medium underline">Reintentar conexión</button></div> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-zinc-400"><label className="flex items-center gap-2">Equipo<select aria-label="Seleccionar equipo" value={selectedDeviceId} onChange={(event) => setSelectedDeviceId(event.target.value)} className="max-w-48 rounded-md border border-black/10 bg-white px-2 py-1 text-xs text-zinc-800 dark:border-white/10 dark:bg-[#111] dark:text-zinc-100">{devices.length ? devices.map((device) => <option key={device.device_id} value={device.device_id}>{device.hostname}{device.local_ip ? ` · ${device.local_ip}` : ""}</option>) : <option value="">Sin equipos</option>}</select><span>{telemetry?.os || "Esperando telemetría"}</span></label><span className="tabular-nums">{updatedAt ? updatedAt.toLocaleTimeString("es-ES") : "Conectando…"}</span></div>
            <div className="grid grid-cols-2 gap-3">
              <MetricCard label="CPU" value={telemetry ? Math.round(telemetry.cpu_percent).toString() : "—"} unit={telemetry ? "%" : undefined} detail="Uso del procesador" percent={telemetry?.cpu_percent} />
              <MetricCard label="Memoria RAM" value={telemetry ? formatPercent(telemetry.ram_used_percent, 0).replace("%", "") : "—"} unit={telemetry ? "%" : undefined} detail={telemetry ? `${telemetry.ram_total_gb} GB totales` : "Esperando lectura"} percent={telemetry?.ram_used_percent} />
              <MetricCard label="Disco" value={telemetry ? formatPercent(telemetry.disk_used_percent, 0).replace("%", "") : "—"} unit={telemetry ? "%" : undefined} detail={telemetry ? `${telemetry.disk_total_gb} GB · ocupación` : "Esperando lectura"} percent={telemetry?.disk_used_percent} />
              <MetricCard label="Temperatura" value={telemetry?.cpu_temp_celsius != null ? Math.round(telemetry.cpu_temp_celsius).toString() : "—"} unit={telemetry?.cpu_temp_celsius != null ? "°C" : undefined} detail={telemetry?.cpu_temp_celsius != null ? "Sensor del procesador" : "Sensor no disponible"} />
            </div>
            <DiagnosticPanel report={report} isLoading={isDiagnosing} error={reportError} generatedAt={report ? new Date(report.generated_at) : null} onRun={() => void handleDiagnose()} disabled={!canDiagnose} />
            <details className="rounded-xl border border-black/[.07] bg-white dark:border-white/[.09] dark:bg-[#0b0b0b]"><summary className="cursor-pointer px-5 py-4 text-xs font-medium">Procesos con mayor consumo</summary><div className="space-y-3 p-3 pt-0"><ProcessTable title="Procesos con más CPU" processes={telemetry?.top_cpu_processes ?? []} metric="cpu" /><ProcessTable title="Procesos con más memoria" processes={telemetry?.top_ram_processes ?? []} metric="ram" /></div></details>
            <details className="px-1 pb-3 text-[11px] leading-relaxed text-zinc-500"><summary className="cursor-pointer">Privacidad y alcance de Specter</summary><p className="mt-2">Specter envía métricas del equipo a Specter. Al diagnosticar o conversar, las métricas, los nombres de procesos y tus preguntas se envían al modelo vía OpenRouter. No ejecuta comandos ni modifica el sistema. Sin S.M.A.R.T. ni registros de eventos.</p></details>
          </div>
        </section>
        <div className={`${view === 'assistant' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col lg:flex`}>
          <DiagnosticChat key={report?.diagnostic_id ?? 'initial'} session={report} isDiagnosing={isDiagnosing} diagnosticError={reportError} canDiagnose={canDiagnose} onRun={() => void handleDiagnose()} onBusyChange={setIsChatBusy} />
        </div>
      </main>}
    </div>
  );
}
