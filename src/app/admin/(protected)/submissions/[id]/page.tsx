import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-auth";
import type { CompanyInput } from "@/domain/company";
import { exportCompanies } from "@/repositories/companies";
import { getSubmission } from "@/repositories/submissions";
import { reject } from "../../../actions";
import { CompanyEditor } from "./CompanyEditor";

type Payload = Record<string, unknown>;

function slugify(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sub = await getSubmission(db(), id);
  if (!sub) notFound();
  const p = sub.payload as Payload;

  let initial: Partial<CompanyInput>;
  if (sub.kind === "correction" && sub.companySlug) {
    initial = (await exportCompanies(db())).find((c) => c.slug === sub.companySlug) ?? {};
  } else {
    initial = {
      slug: slugify(String(p.name ?? "")),
      name: String(p.name ?? ""),
      website: String(p.website ?? ""),
      address: String(p.address ?? ""),
      status: "private",
    };
  }

  return (
    <>
      <p><Link href="/admin">Back to queue</Link></p>
      <h1 className="admin__h1">{sub.kind === "new_company" ? "New startup submission" : `Correction to ${sub.companyName}`}</h1>
      <p className="muted">
        Received {new Date(sub.createdAt).toLocaleString("en-US")}. Status: {sub.status}.
        {sub.contactEmail && <> Contact: <a href={`mailto:${sub.contactEmail}`}>{sub.contactEmail}</a>.</>}
      </p>

      <section className="submitted">
        <h2 className="admin__h2">What they sent</h2>
        <dl className="kv">
          {Object.entries(p).filter(([k]) => k !== "kind").map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                {Array.isArray(v)
                  ? v.map((x) => <div key={String(x)}><SafeLink value={String(x)} /></div>)
                  : <SafeLink value={String(v)} />}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {sub.status === "pending" ? (
        <>
          <section>
            <h2 className="admin__h2">Verify and publish</h2>
            <p className="muted">
              Check every value against a public source. Velpo shows nothing without a source link: an address needs one, and a
              valuation needs a source and an as-of date. Leave the valuation empty to show “Undisclosed”.
            </p>
            <CompanyEditor submissionId={sub.id} initial={initial} lockSlug={sub.kind === "correction"} />
          </section>
          <section>
            <h2 className="admin__h2">Or close without changes</h2>
            <form action={reject} className="form form--inline">
              <input type="hidden" name="submissionId" value={sub.id} />
              <label className="field"><span>Note <small>(optional)</small></span><input name="note" maxLength={500} /></label>
              <button type="submit" name="status" value="rejected" className="btn">Reject</button>
              <button type="submit" name="status" value="spam" className="btn">Mark as spam</button>
            </form>
          </section>
        </>
      ) : (
        <p className="notice">Already reviewed{sub.reviewNote ? `: ${sub.reviewNote}` : "."}</p>
      )}
    </>
  );
}

/** Renders user-supplied URLs as inert text unless they are https (no javascript: links). */
function SafeLink({ value }: { value: string }) {
  return /^https:\/\/[^\s]+$/.test(value) ? (
    <a href={value} target="_blank" rel="noopener noreferrer nofollow">{value}</a>
  ) : (
    <span className="pre">{value}</span>
  );
}
