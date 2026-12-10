"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CompanyDetailView } from "./CompanyDetailView";
import { JobList } from "./JobList";
import { track } from "./analytics";
import { SearchBox } from "./SearchBox";
import { SiteFooter } from "./SiteFooter";
import { AccountLink, AlertButton } from "./session";
import {
  DEFAULT_FILTERS, filterCompanies, jobCount, valuationLine, type CompanyDetail, type CompanySummary, type Filters,
} from "./types";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="map" aria-hidden="true" />,
});

type Props = { initial: CompanySummary[] };

export function Explorer({ initial }: Props) {
  const [companies, setCompanies] = useState(initial);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [text, setText] = useState("");
  const [jobQuery, setJobQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ slug: string; data: CompanyDetail | null; error: boolean } | null>(null);
  const current = loaded && loaded.slug === selected ? loaded : null;
  const detail = current?.data ?? null;
  const detailError = current?.error ?? false;

  // Fallback when the page was built without database access.
  useEffect(() => {
    if (initial.length > 0) return;
    fetch("/api/companies")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((b: { items: CompanySummary[] }) => setCompanies(b.items))
      .catch(() => {});
  }, [initial.length]);

  // Deep link: ?company=slug
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("company");
    // Reading the URL is only possible after hydration (the page is statically rendered).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (slug) setSelected(slug);
  }, []);

  useEffect(() => {
    const u = new URL(window.location.href);
    if (selected) u.searchParams.set("company", selected);
    else u.searchParams.delete("company");
    window.history.replaceState(null, "", u);
    if (!selected) return;
    const ctrl = new AbortController();
    fetch(`/api/companies/${selected}`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setLoaded({ slug: selected, data: (await r.json()) as CompanyDetail, error: false });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setLoaded({ slug: selected, data: null, error: true });
      });
    return () => ctrl.abort();
  }, [selected]);

  const visible = useMemo(() => filterCompanies(companies, filters), [companies, filters]);
  const visibleSlugs = useMemo(() => visible.map((c) => c.slug), [visible]);
  const totalJobs = useMemo(() => companies.reduce((a, c) => a + c.openJobs, 0), [companies]);

  const select = useCallback((slug: string) => {
    setJobQuery("");
    setSelected(slug);
    track("company_view", { slug });
  }, []);

  useEffect(() => {
    track("page_view", { path: "/" });
  }, []);

  const toggle = (k: "hiring" | "remote") => setFilters((f) => ({ ...f, [k]: !f[k] }));
  const setStatus = (status: Filters["status"]) => setFilters((f) => ({ ...f, status: f.status === status ? "any" : status }));

  return (
    <div className="explorer">
      <section className="panel" aria-label="Companies and jobs">
        <header className="panel__head">
          <div className="brand">
            <h1 className="brand__name">
              <button
                type="button"
                className="brand__home"
                onClick={() => { setSelected(null); setJobQuery(""); setText(""); }}
              >
                Velpo
              </button>
            </h1>
            <span className="brand__meta num">
              {companies.length} SF startups, {totalJobs.toLocaleString("en-US")} open roles
            </span>
            <AccountLink />
          </div>
          <SearchBox
            value={text}
            onChange={setText}
            onPickCompany={select}
            onSubmitQuery={(q) => {
              setSelected(null);
              setJobQuery(q.length >= 2 ? q : "");
              if (q.length >= 2) track("search", { path: q.slice(0, 80) });
            }}
          />
          <div className="filters" role="group" aria-label="Filters">
            <button type="button" className="chip" aria-pressed={filters.hiring} onClick={() => toggle("hiring")}>
              Hiring now
            </button>
            <button type="button" className="chip" aria-pressed={filters.remote} onClick={() => toggle("remote")}>
              Remote roles
            </button>
            <button type="button" className="chip" aria-pressed={filters.status === "private"} onClick={() => setStatus("private")}>
              Private
            </button>
            <button type="button" className="chip" aria-pressed={filters.status === "public"} onClick={() => setStatus("public")}>
              Public
            </button>
          </div>
        </header>

        <div className="panel__body">
          {selected ? (
            <div className="detail">
              <button type="button" className="detail__back" onClick={() => setSelected(null)}>
                Back to all companies
              </button>
              {detailError && <p className="notice">This company couldn’t load. Pick it again or try later.</p>}
              {!detail && !detailError && <p className="muted">Loading…</p>}
              {detail && detail.slug === selected && <CompanyDetailView c={detail} remote={filters.remote} />}
              {detail && (
                <p className="muted" style={{ marginTop: 20 }}>
                  <Link href={`/companies/${detail.slug}`}>Open the full page for {detail.name}</Link>
                </p>
              )}
            </div>
          ) : jobQuery ? (
            <div className="detail">
              <h2 className="section-title">Roles matching “{jobQuery}”</h2>
              <AlertButton key={jobQuery} q={jobQuery} remote={filters.remote} label={`Email me new “${jobQuery}” roles`} />
              <JobList q={jobQuery} remote={filters.remote} showCompany />
            </div>
          ) : visible.length === 0 ? (
            <p className="empty">No companies match these filters. Turn one off to see more.</p>
          ) : (
            <ul className="rows">
              {visible.map((c) => (
                <li key={c.slug}>
                  {/* Real links (crawlable, open in new tab); a plain click selects in place. */}
                  <a
                    href={`/companies/${c.slug}`}
                    className="row"
                    aria-current={c.slug === selected}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                      e.preventDefault();
                      select(c.slug);
                    }}
                  >
                    <span className="row__name">{c.name}</span>
                    <span className={`row__jobs num${c.openJobs === 0 || !c.jobsTracked ? " row__jobs--none" : ""}`}>{jobCount(c.openJobs, c.jobsTracked)}</span>
                    <span className="row__meta num">{valuationLine(c)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <SiteFooter />
        </div>
      </section>

      <MapView visibleSlugs={visibleSlugs} selected={selected} onSelect={select} />
    </div>
  );
}
