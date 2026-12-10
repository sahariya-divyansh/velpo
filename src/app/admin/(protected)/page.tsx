import Link from "next/link";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-auth";
import { analyticsSummary } from "@/repositories/analytics";
import { listSubmissions, type SubmissionRow } from "@/repositories/submissions";

const DONE: Record<string, string> = {
  approved: "Approved. The change is live and recorded in the audit log.",
  rejected: "Rejected.",
  spam: "Marked as spam.",
};

function title(s: SubmissionRow): string {
  const p = s.payload as { name?: string; field?: string };
  return s.kind === "new_company" ? `New startup: ${p.name ?? "unnamed"}` : `Correction to ${s.companyName ?? "a company"} (${p.field})`;
}

const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  await requireAdmin();
  const done = (await searchParams).done;
  const [pending, stats] = await Promise.all([listSubmissions(db(), "pending"), analyticsSummary(db(), 30)]);
  const total = (n: string) => stats.totals.find((t) => t.name === n)?.n ?? 0;

  return (
    <>
      {done && DONE[done] && <p className="notice" role="status">{DONE[done]}</p>}

      <h1 className="admin__h1">Review queue</h1>
      {pending.length === 0 ? (
        <p className="muted">Nothing to review.</p>
      ) : (
        <table className="table">
          <thead><tr><th>Submission</th><th>Received</th></tr></thead>
          <tbody>
            {pending.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/admin/submissions/${s.id}`}>{title(s)}</Link></td>
                <td className="num">{when(s.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="admin__h2">Last 30 days</h2>
      <dl className="facts facts--wide">
        <div><dt>Page views</dt><dd className="num">{total("page_view").toLocaleString("en-US")}</dd></div>
        <div><dt>Company views</dt><dd className="num">{total("company_view").toLocaleString("en-US")}</dd></div>
        <div><dt>Job clicks</dt><dd className="num">{total("job_click").toLocaleString("en-US")}</dd></div>
        <div><dt>Searches</dt><dd className="num">{total("search").toLocaleString("en-US")}</dd></div>
      </dl>
      <div className="admin__cols">
        <section>
          <h3 className="section-title">Most viewed companies</h3>
          <ol className="ranked">{stats.topCompanies.map((c) => <li key={c.slug}><span>{c.slug}</span><span className="num">{c.n}</span></li>)}</ol>
          {stats.topCompanies.length === 0 && <p className="muted">No data yet.</p>}
        </section>
        <section>
          <h3 className="section-title">Top searches</h3>
          <ol className="ranked">{stats.topSearches.map((c) => <li key={c.term}><span>{c.term}</span><span className="num">{c.n}</span></li>)}</ol>
          {stats.topSearches.length === 0 && <p className="muted">No data yet.</p>}
        </section>
        <section>
          <h3 className="section-title">Referrers</h3>
          <ol className="ranked">{stats.topReferrers.map((c) => <li key={c.host}><span>{c.host}</span><span className="num">{c.n}</span></li>)}</ol>
          {stats.topReferrers.length === 0 && <p className="muted">No data yet.</p>}
        </section>
      </div>
    </>
  );
}
