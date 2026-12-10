"use client";

import { useState } from "react";
import { useHydrated } from "@/ui/useHydrated";

export function LoginForm({ next }: { next: string }) {
  const [state, setState] = useState<{ phase: "idle" | "sending" | "sent"; error: string | null; email: string }>({
    phase: "idle", error: null, email: "",
  });

  const hydrated = useHydrated();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setState({ phase: "sending", error: null, email });
    try {
      const res = await fetch("/api/auth/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, next }),
      });
      if (res.ok) return setState({ phase: "sent", error: null, email });
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setState({
        phase: "idle", email,
        error: res.status === 429 ? "Too many requests. Wait 15 minutes and try again." : body?.error?.message ?? "Enter a valid email address.",
      });
    } catch {
      setState({ phase: "idle", email, error: "Couldn’t reach Velpo. Check your connection and try again." });
    }
  }

  if (state.phase === "sent") {
    return (
      <div className="notice" role="status">
        <p><strong>Check your email.</strong> We sent a sign-in link to {state.email}. It works once and expires in 15 minutes.</p>
      </div>
    );
  }
  return (
    <form className="form" method="post" onSubmit={onSubmit}>
      <label className="field">
        <span>Email</span>
        <input name="email" type="email" required autoComplete="email" defaultValue={state.email} />
      </label>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--solid" disabled={!hydrated || state.phase === "sending"}>
        {state.phase === "sending" ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
