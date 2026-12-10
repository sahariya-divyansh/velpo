import { formatUsd } from "@/domain/company";
import { JobList } from "./JobList";
import { AlertButton } from "./session";
import { jobCount, VALUATION_KIND_LABEL, type CompanyDetail } from "./types";

function fmtDate(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const STATUS: Record<CompanyDetail["status"], string> = { private: "Private", public: "Public", acquired: "Acquired" };

/** Shared between the explorer panel and the standalone company page. */
export function CompanyDetailView({ c, remote, headingLevel = 2 }: { c: CompanyDetail; remote: boolean; headingLevel?: 1 | 2 }) {
  const H = headingLevel === 1 ? "h1" : "h2";
  const host = new URL(c.website).host.replace(/^www\./, "");
  return (
    <article>
      <H className="detail__name">{c.name}</H>
      <p className="detail__sub">
        <a href={c.website} target="_blank" rel="noopener noreferrer">{host}</a>
        <br />
        {c.address} (<a href={c.addressSourceUrl} target="_blank" rel="noopener noreferrer">address source</a>)
      </p>

      <dl className="facts">
        <div>
          <dt>Latest valuation</dt>
          <dd className="num">
            <span data-testid="valuation">{c.status === "public" ? "Public company" : c.valuation.label}</span>
            {c.valuation.kind === "disclosed" && (
              <small>
                As of {fmtDate(c.valuation.asOf)}.{" "}
                <a href={c.valuation.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a>
              </small>
            )}
            {c.valuation.kind === "undisclosed" && c.status !== "public" && <small>No sourced figure</small>}
          </dd>
        </div>
        <div>
          <dt>Hiring</dt>
          <dd className="num">{jobCount(c.openJobs, c.jobsTracked)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{STATUS[c.status]}</dd>
        </div>
        <div>
          <dt>Founded</dt>
          <dd className="num">{c.foundedYear ?? "Not listed"}</dd>
        </div>
      </dl>

      {c.departments.length > 0 && (
        <>
          <h3 className="section-title">Teams hiring</h3>
          <ul className="depts">
            {c.departments.map((d) => (
              <li key={d.name} className="dept num">
                {d.name} ({d.openJobs})
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="section-title">Open roles</h3>
      {c.jobsTracked && <AlertButton company={c.slug} remote={remote} label={`Email me new roles at ${c.name}`} />}
      <JobList company={c.slug} remote={remote} />

      {c.valuations.length > 0 && (
        <>
          <h3 className="section-title">Valuation history</h3>
          <table className="history">
            <thead className="sr-only">
              <tr><th>Event</th><th>Valuation</th></tr>
            </thead>
            <tbody>
              {c.valuations.map((v) => (
                <tr key={v.asOf + v.kind}>
                  <td>
                    {fmtDate(v.asOf)}. {v.round ?? VALUATION_KIND_LABEL[v.kind]}{" "}
                    (<a href={v.sourceUrl} target="_blank" rel="noopener noreferrer">source</a>)
                  </td>
                  <td className="num">{formatUsd(v.amountUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <p className="report">
        Something wrong or out of date? <a href={`/report?company=${c.slug}`}>Report an error</a>
      </p>
    </article>
  );
}
