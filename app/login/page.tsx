"use client";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <form
        className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
          setBusy(false);
          if (r.ok) window.location.href = "/dashboard";
          else setErr((await r.json().catch(() => ({}))).error || "Couldn't sign in");
        }}
      >
        <div className="mb-6 flex items-center gap-2.5">
          <LogoMark size={30} />
          <span className="text-[17px] font-semibold">Tavin Terminal</span>
        </div>
        <label className="mb-1 block text-[12px] text-muted">Email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" required
          className="mb-3 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[13px] outline-none focus:border-accent" />
        <label className="mb-1 block text-[12px] text-muted">Password</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" required
          className="mb-4 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[13px] outline-none focus:border-accent" />
        {err && <div className="mb-3 text-[12px] text-down">{err}</div>}
        <button disabled={busy} className="w-full rounded-lg bg-accent py-2 text-[13px] font-semibold text-white disabled:opacity-50">
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="mt-4 text-[11px] text-faint">Stays signed in for 30 days on this device.</p>
      </form>
    </div>
  );
}
