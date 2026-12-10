"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type User = { email: string; role: "user" | "admin" };
type Session = {
  ready: boolean;
  user: User | null;
  saved: ReadonlySet<string>;
  toggleSave: (jobId: string) => Promise<void>;
};

const Ctx = createContext<Session>({ ready: false, user: null, saved: new Set(), toggleSave: async () => {} });

/** Pages stay static/CDN-cached; who is signed in is fetched client-side from /api/me. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ ready: boolean; user: User | null; saved: Set<string> }>({ ready: false, user: null, saved: new Set() });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null, savedJobIds: [] }))
      .then((b: { user: User | null; savedJobIds: string[] }) => {
        if (!cancelled) setState({ ready: true, user: b.user, saved: new Set(b.savedJobIds) });
      })
      .catch(() => !cancelled && setState((s) => ({ ...s, ready: true })));
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleSave = useCallback(async (jobId: string) => {
    let wasSaved = false;
    setState((s) => {
      wasSaved = s.saved.has(jobId);
      const saved = new Set(s.saved);
      if (wasSaved) saved.delete(jobId);
      else saved.add(jobId);
      return { ...s, saved };
    });
    const res = wasSaved
      ? await fetch(`/api/saved-jobs?jobId=${jobId}`, { method: "DELETE" })
      : await fetch("/api/saved-jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
    if (!res.ok) {
      // Roll back the optimistic update.
      setState((s) => {
        const saved = new Set(s.saved);
        if (wasSaved) saved.add(jobId);
        else saved.delete(jobId);
        return { ...s, saved };
      });
    }
  }, []);

  const value = useMemo(() => ({ ...state, toggleSave }), [state, toggleSave]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

function currentPath(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname + window.location.search;
}

export function AccountLink() {
  const { ready, user } = useSession();
  if (!ready) return <span className="account-link" aria-hidden="true" />;
  return user ? (
    <Link className="account-link" href="/account">Account</Link>
  ) : (
    <Link className="account-link" href={`/login?next=${encodeURIComponent(currentPath())}`}>Sign in</Link>
  );
}

export function SaveButton({ jobId, title }: { jobId: string; title: string }) {
  const { ready, user, saved, toggleSave } = useSession();
  if (!ready) return null;
  if (!user) {
    return (
      <Link className="save" href={`/login?next=${encodeURIComponent(currentPath())}`} aria-label={`Sign in to save ${title}`}>
        Save
      </Link>
    );
  }
  const on = saved.has(jobId);
  return (
    <button type="button" className="save" aria-pressed={on} aria-label={`${on ? "Unsave" : "Save"} ${title}`} onClick={() => void toggleSave(jobId)}>
      {on ? "Saved" : "Save"}
    </button>
  );
}

export function AlertButton({ company, q, remote, label }: { company?: string; q?: string; remote?: boolean; label: string }) {
  const { ready, user } = useSession();
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  if (!ready) return null;
  if (!user) {
    return (
      <p className="alert-cta">
        <Link href={`/login?next=${encodeURIComponent(currentPath())}`}>Sign in</Link> to get an email when new roles are posted.
      </p>
    );
  }
  if (status === "done") {
    return <p className="alert-cta" role="status">Alert set. You’ll get a daily email when new roles match. <Link href="/account">Manage alerts</Link></p>;
  }
  async function create() {
    setStatus("busy");
    const res = await fetch("/api/alerts", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company, q, remote: remote || undefined }),
    });
    if (res.ok) return setStatus("done");
    const b = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    setMsg(b?.error?.message ?? "Couldn’t create the alert. Try again.");
    setStatus("error");
  }
  return (
    <p className="alert-cta">
      <button type="button" className="btn" onClick={create} disabled={status === "busy"}>{label}</button>
      {msg && <span className="notice" role="alert">{msg}</span>}
    </p>
  );
}
