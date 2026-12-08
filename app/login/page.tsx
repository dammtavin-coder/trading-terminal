"use client";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";

const input = "mb-3 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[13px] outline-none focus:border-accent";

export default function Login() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/session").then((r) => r.json()).then((s) => {
      if (s.user) window.location.href = "/dashboard";
      setNeedsCode(!!s.signupCode);
    }).catch(() => {});
  }, []);

  const signup = mode === "signup";
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <form
        className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          const r = await fetch(signup ? "/api/signup" : "/api/login", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify(signup ? { name, email, password, code } : { email, password }),
          });
          setBusy(false);
          if (r.ok) window.location.href = "/dashboard";
          else setErr((await r.json().catch(() => ({}))).error || "Something went wrong");
        }}
      >
        <div className="mb-5 flex items-center gap-2.5">
          <LogoMark size={30} />
          <span className="text-[17px] font-semibold">Tavin Terminal</span>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-lg bg-bg/60 p-1 text-[12px]">
          {(["login", "signup"] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setErr(""); }}
              className={`rounded-md py-1.5 font-semibold ${mode === m ? "bg-raised text-fg" : "text-muted"}`}>
              {m === "login" ? "Log in" : "Create account"}
            </button>
          ))}
        </div>

        {signup && (<>
          <label className="mb-1 block text-[12px] text-muted">Your name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="nickname" required className={input} />
        </>)}
        <label className="mb-1 block text-[12px] text-muted">Email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" required className={input} />
        <label className="mb-1 block text-[12px] text-muted">Password{signup && <span className="text-faint"> · at least 8 characters</span>}</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" minLength={signup ? 8 : undefined}
          autoComplete={signup ? "new-password" : "current-password"} required className={input} />
        {signup && needsCode && (<>
          <label className="mb-1 block text-[12px] text-muted">Invite code</label>
          <input value={code} onChange={(e) => setCode(e.target.value)} required className={input} />
        </>)}

        {err && <div className="mb-3 text-[12px] text-down">{err}</div>}
        <button disabled={busy} className="mt-1 w-full rounded-lg bg-accent py-2 text-[13px] font-semibold text-white disabled:opacity-50">
          {busy ? "One moment…" : signup ? "Create account" : "Log in"}
        </button>
        <p className="mt-4 text-[11px] text-faint">
          {signup ? "Your watchlist, picks and alerts are private to your account." : "Stays signed in for 30 days on this device."}
        </p>
      </form>
    </div>
  );
}
