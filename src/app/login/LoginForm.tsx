"use client";
import { useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

/** Email magic link, or a code by text message. Both are handled by Supabase Auth. */
export function LoginForm({ supabaseUrl, supabaseAnonKey, next }: { supabaseUrl: string; supabaseAnonKey: string; next: string }) {
  const supabase = useMemo(() => createBrowserClient(supabaseUrl, supabaseAnonKey), [supabaseUrl, supabaseAnonKey]);
  const [mode, setMode] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"start" | "email_sent" | "code_sent">("start");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<{ error: { message: string } | null }>, then: () => void) => {
    setBusy(true);
    setError("");
    const { error } = await fn();
    setBusy(false);
    if (error) setError(error.message);
    else then();
  };
  const ukPhone = (p: string) => {
    const d = p.replace(/[^\d+]/g, "");
    return d.startsWith("+") ? d : d.startsWith("0") ? "+44" + d.slice(1) : "+" + d;
  };
  const callback = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next || "/")}`;

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button className={mode === "email" ? "btn-navy btn-sm" : "btn-ghost btn-sm"} onClick={() => { setMode("email"); setStage("start"); }}>Email link</button>
        <button className={mode === "phone" ? "btn-navy btn-sm" : "btn-ghost btn-sm"} onClick={() => { setMode("phone"); setStage("start"); }}>Text me a code</button>
      </div>
      {mode === "email" && stage === "start" && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback() } }), () => setStage("email_sent")); }}>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn-primary mt-3 w-full" disabled={busy}>{busy ? "Sending…" : "Email me a sign-in link"}</button>
        </form>
      )}
      {stage === "email_sent" && <p className="rounded-xl bg-success/10 p-3 text-sm">Check your email. Tap the link we sent to {email} to sign in.</p>}
      {mode === "phone" && stage === "start" && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => supabase.auth.signInWithOtp({ phone: ukPhone(phone) }), () => setStage("code_sent")); }}>
          <label className="label" htmlFor="phone">Mobile number</label>
          <input id="phone" className="input" type="tel" autoComplete="tel" placeholder="07…" required value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button className="btn-primary mt-3 w-full" disabled={busy}>{busy ? "Sending…" : "Text me a code"}</button>
        </form>
      )}
      {stage === "code_sent" && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => supabase.auth.verifyOtp({ phone: ukPhone(phone), token: code, type: "sms" }), () => { window.location.href = next || "/"; }); }}>
          <label className="label" htmlFor="code">6-digit code</label>
          <input id="code" className="input tracking-widest" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-primary mt-3 w-full" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
        </form>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
