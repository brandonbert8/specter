"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Dashboard } from "@/components/dashboard";

type User = { user_id: string; email: string };

export function AuthGate() {
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    void fetch("/api/auth/me", { cache: "no-store" }).then((response) => response.json()).then((data) => setUser(data.user ?? null)).catch(() => setUser(null)).finally(() => setChecked(true));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(register ? "/api/auth/register" : "/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No se pudo validar la cuenta.");
      setUser(data.user); setPassword("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo conectar."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null); setAccountOpen(false);
  }

  if (!checked) return <div className="grid min-h-dvh place-items-center text-sm text-zinc-500">Cargando Specter…</div>;
  if (user) return <>
    <Dashboard onAccountClick={() => setAccountOpen(true)} userEmail={user.email} />
    {accountOpen ? <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="account-title" className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#111512]">
        <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-emerald-600">Cuenta Specter</p><h2 id="account-title" className="mt-1 text-lg font-semibold">{user.email}</h2></div><button type="button" onClick={() => setAccountOpen(false)} className="text-xl text-zinc-400" aria-label="Cerrar">×</button></div>
        <p className="mt-4 text-sm leading-relaxed text-zinc-500">Tu sesi?n est? activa. Administra las claves persistentes de tus equipos desde la secci?n API keys de la barra superior.</p>
        {error ? <p role="alert" className="mt-3 text-xs text-red-600">{error}</p> : null}
        <div className="mt-6 flex justify-between border-t border-black/[.07] pt-4 dark:border-white/[.08]"><button type="button" onClick={() => void signOut()} className="text-xs text-zinc-500 underline">Cerrar sesión</button><button type="button" onClick={() => setAccountOpen(false)} className="secondary-button">Listo</button></div>
      </section>
    </div> : null}
  </>;

  return <main className="grid min-h-dvh place-items-center bg-[#f5f7f6] p-4 dark:bg-[#090c0a]"><section className="w-full max-w-sm rounded-2xl border border-black/[.08] bg-white p-7 shadow-xl dark:border-white/[.08] dark:bg-[#101311]">
    <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-600">Specter / Workspace</p><h1 className="mt-3 text-2xl font-semibold">{register ? "Crea tu cuenta" : "Inicia sesión"}</h1><p className="mt-2 text-sm leading-relaxed text-zinc-500">{register ? "Tu cuenta mantiene las PCs y sus diagnósticos separados." : "Accede a los equipos vinculados a tu cuenta."}</p>
    <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4"><label className="block text-xs font-medium">Correo<input autoComplete="email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 block w-full rounded-lg border border-black/10 bg-transparent px-3 py-2.5 text-sm dark:border-white/10" /></label><label className="block text-xs font-medium">Contraseña<input autoComplete={register ? "new-password" : "current-password"} type="password" required minLength={register ? 12 : 1} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 block w-full rounded-lg border border-black/10 bg-transparent px-3 py-2.5 text-sm dark:border-white/10" />{register ? <span className="mt-1 block text-[10px] text-zinc-500">Usa al menos 12 caracteres.</span> : null}</label>
      {error ? <p role="alert" className="text-xs text-red-600">{error}</p> : null}<button type="submit" disabled={busy} className="primary-button w-full justify-center">{busy ? "Un momento…" : register ? "Crear cuenta" : "Iniciar sesión"}</button></form>
    <p className="mt-5 text-center text-xs text-zinc-500">{register ? "¿Ya tienes cuenta?" : "¿Primera vez aquí?"} <button type="button" onClick={() => { setRegister(!register); setError(""); }} className="font-medium text-emerald-700 underline dark:text-emerald-400">{register ? "Inicia sesión" : "Crea una cuenta"}</button></p>
  </section></main>;
}
