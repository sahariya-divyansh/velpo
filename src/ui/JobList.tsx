"use client";

import { useEffect, useState } from "react";
import { track } from "./analytics";
import { SaveButton } from "./session";
import type { JobItem } from "./types";

type Props = {
  company?: string;
  q?: string;
  remote?: boolean;
  showCompany?: boolean;
  pageSize?: number;
};

type State = { items: JobItem[]; next: string | null; loading: boolean; error: string | null };

function url(p: Props, cursor?: string | null) {
  const s = new URLSearchParams({ limit: String(p.pageSize ?? 20) });
  if (p.company) s.set("company", p.company);
  if (p.q) s.set("q", p.q);
  if (p.remote) s.set("remote", "true");
  if (cursor) s.set("cursor", cursor);
  return `/api/jobs?${s}`;
}

function postedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 60) return `Posted ${days} days ago`;
  return `Posted ${new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}

/** Open jobs with cursor-based "Show more". Remounts (fresh state) whenever the query changes. */
export function JobList(props: Props) {
  return <JobListInner key={url(props)} {...props} />;
}

function JobListInner(props: Props) {
  const [s, setS] = useState<State>({ items: [], next: null, loading: true, error: null });
  const key = url(props);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(key, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const b = (await r.json()) as { items: JobItem[]; nextCursor: string | null };
        setS({ items: b.items, next: b.nextCursor, loading: false, error: null });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setS((x) => ({ ...x, loading: false, error: "Jobs couldn’t load. Try again in a moment." }));
      });
    return () => ctrl.abort();
  }, [key]);

  async function more() {
    if (!s.next) return;
    setS((x) => ({ ...x, loading: true }));
    try {
      const r = await fetch(url(props, s.next));
      if (!r.ok) throw new Error(String(r.status));
      const b = (await r.json()) as { items: JobItem[]; nextCursor: string | null };
      setS((x) => ({ items: [...x.items, ...b.items], next: b.nextCursor, loading: false, error: null }));
    } catch {
      setS((x) => ({ ...x, loading: false, error: "More jobs couldn’t load. Try again." }));
    }
  }

  if (s.error && s.items.length === 0) return <p className="notice">{s.error}</p>;
  if (!s.loading && s.items.length === 0) {
    return <p className="muted">No open roles match. Clear the search or turn off “Remote roles”.</p>;
  }

  return (
    <div aria-busy={s.loading}>
      <ul className="jobs">
        {s.items.map((j) => (
          <li key={j.id} className="job job--row">
            <a href={j.url} target="_blank" rel="noopener noreferrer" onClick={() => track("job_click", { slug: j.company.slug })}>
              <div className="job__title">{j.title}</div>
              <div className="job__meta">
                {props.showCompany && <span className="job__company">{j.company.name}. </span>}
                {[j.locationText, j.remote ? "Remote" : null, postedLabel(j.postedAt)].filter(Boolean).join(". ")}
              </div>
            </a>
            <SaveButton jobId={j.id} title={j.title} />
          </li>
        ))}
      </ul>
      {s.loading && s.items.length === 0 && <p className="muted">Loading jobs…</p>}
      {s.error && <p className="notice">{s.error}</p>}
      {s.next && (
        <button type="button" className="btn" onClick={more} disabled={s.loading}>
          {s.loading ? "Loading…" : "Show more jobs"}
        </button>
      )}
    </div>
  );
}
