"use client";

import { useState, type FormEvent } from "react";

type Step = { kind: "password" } | { kind: "code"; sentTo: string };

async function post(url: string, payload?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    data?: { step: "done" | "code"; sentTo?: string; user?: { role: string } };
    error?: { message: string };
  };
  if (!res.ok || !json.data) throw new Error(json.error?.message ?? "Something went wrong. Please try again.");
  return json.data;
}

const input =
  "w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/30";
const button =
  "w-full rounded-lg bg-sky-500 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50";

export function LoginForm({ next }: { next: string }) {
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function finish(role?: string) {
    // admins land on the dashboard unless they were heading somewhere specific
    window.location.assign(next === "/" && role === "ADMIN" ? "/admin" : next);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const result = await post("/api/auth/login", { email, password });
      setPassword("");
      if (result.step === "code") setStep({ kind: "code", sentTo: result.sentTo ?? email });
      else finish(result.user?.role);
    });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const result = await post("/api/auth/verify", { code });
      finish(result.user?.role);
    });
  };

  const resend = () =>
    void run(async () => {
      const result = await post("/api/auth/resend-code");
      setCode("");
      setNotice(`A new code was sent to ${result.sentTo}.`);
    });

  return (
    <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-6 shadow-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">Sela</p>
      {step.kind === "password" ? (
        <form onSubmit={submitPassword} className="mt-2 space-y-4">
          <h1 className="text-xl font-semibold">Sign in</h1>
          <label className="block space-y-1.5">
            <span className="text-sm text-white/70">Email</span>
            <input className={input} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm text-white/70">Password</span>
            <input
              className={input}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
          <button className={button} disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      ) : (
        <form onSubmit={submitCode} className="mt-2 space-y-4">
          <h1 className="text-xl font-semibold">Check your email</h1>
          <p className="text-sm text-white/70">
            We sent a sign-in code to <span className="font-medium text-white">{step.sentTo}</span>. It expires in a few minutes.
          </p>
          <label className="block space-y-1.5">
            <span className="text-sm text-white/70">Code</span>
            <input
              className={`${input} text-center font-mono text-lg tracking-[0.4em]`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6,10}"
              maxLength={10}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
          {notice && <p className="text-sm text-emerald-300">{notice}</p>}
          <button className={button} disabled={busy || code.length < 6}>
            {busy ? "Checking…" : "Verify and continue"}
          </button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-sky-300 hover:underline disabled:opacity-50" onClick={resend} disabled={busy}>
              Send a new code
            </button>
            <button
              type="button"
              className="text-white/60 hover:underline"
              onClick={() => {
                setStep({ kind: "password" });
                setCode("");
                setError(null);
                setNotice(null);
              }}
            >
              Start over
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
