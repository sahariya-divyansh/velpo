"use client";

import Link from "next/link";
import { useState } from "react";
import { useHydrated } from "@/ui/useHydrated";
import { CORRECTION_FIELDS } from "@/domain/submission";

type Props =
  | { kind: "new_company" }
  | { kind: "correction"; company: { slug: string; name: string } };

const FIELD_LABEL: Record<(typeof CORRECTION_FIELDS)[number], string> = {
  address: "Address or location",
  valuation: "Valuation",
  website: "Website",
  jobs: "Job listings",
  name: "Company name",
  other: "Something else",
};

type State = { phase: "idle" | "sending" | "sent"; error: string | null };

export function SubmissionForm(props: Props) {
  const [s, setS] = useState<State>({ phase: "idle", error: null });
  // Until hydrated, a click would do a native GET submit and put the fields (including email) in the URL.
  const hydrated = useHydrated();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    const body =
      props.kind === "new_company"
        ? {
            kind: "new_company",
            name: str("name"),
            website: str("website"),
            address: str("address") || undefined,
            sourceUrls: str("sources").split(/\s+/).filter(Boolean),
            message: str("message") || undefined,
            contactEmail: str("email") || undefined,
            website2: str("website2"),
          }
        : {
            kind: "correction",
            companySlug: props.company.slug,
            field: str("field"),
            message: str("message"),
            sourceUrl: str("source") || undefined,
            contactEmail: str("email") || undefined,
            website2: str("website2"),
          };
    setS({ phase: "sending", error: null });
    try {
      const res = await fetch("/api/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) return setS({ phase: "sent", error: null });
      const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setS({
        phase: "idle",
        error: res.status === 429 ? "You’ve sent several reports recently. Try again in an hour." : err?.error?.message ?? "Couldn’t send. Check the fields and try again.",
      });
    } catch {
      setS({ phase: "idle", error: "Couldn’t reach Velpo. Check your connection and try again." });
    }
  }

  if (s.phase === "sent") {
    return (
      <div className="notice" role="status">
        <p><strong>Thanks, we got it.</strong> An editor checks every submission against its sources before anything changes on Velpo.</p>
        <p><Link href={props.kind === "correction" ? `/companies/${props.company.slug}` : "/"}>Back to {props.kind === "correction" ? props.company.name : "the map"}</Link></p>
      </div>
    );
  }

  return (
    <form className="form" method="post" onSubmit={onSubmit}>
      {props.kind === "new_company" ? (
        <>
          <label className="field">
            <span>Company name</span>
            <input name="name" required minLength={2} maxLength={120} autoComplete="organization" />
          </label>
          <label className="field">
            <span>Website</span>
            <input name="website" type="url" required placeholder="https://" pattern="https://.*" />
          </label>
          <label className="field">
            <span>San Francisco office address <small>(optional)</small></span>
            <input name="address" maxLength={200} autoComplete="street-address" />
          </label>
          <label className="field">
            <span>Source links</span>
            <small>Pages that confirm the company and its SF office, such as a press release, filing or the company’s own site. One per line.</small>
            <textarea name="sources" rows={3} required />
          </label>
          <label className="field">
            <span>Anything else <small>(optional)</small></span>
            <textarea name="message" rows={3} maxLength={2000} />
          </label>
        </>
      ) : (
        <>
          <label className="field">
            <span>What’s wrong?</span>
            <select name="field" required defaultValue="">
              <option value="" disabled>Choose one</option>
              {CORRECTION_FIELDS.map((f) => (
                <option key={f} value={f}>{FIELD_LABEL[f]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Details</span>
            <textarea name="message" rows={4} required minLength={10} maxLength={2000} placeholder="What’s incorrect, and what should it say?" />
          </label>
          <label className="field">
            <span>Source link <small>(optional, speeds up review)</small></span>
            <input name="source" type="url" placeholder="https://" pattern="https://.*" />
          </label>
        </>
      )}
      <label className="field">
        <span>Your email <small>(optional, only to ask about this report)</small></span>
        <input name="email" type="email" maxLength={200} autoComplete="email" />
      </label>
      <label className="hp" aria-hidden="true">
        Leave this empty
        <input name="website2" tabIndex={-1} autoComplete="off" />
      </label>
      {s.error && <p className="notice" role="alert">{s.error}</p>}
      <button type="submit" className="btn btn--solid" disabled={!hydrated || s.phase === "sending"}>
        {s.phase === "sending" ? "Sending…" : props.kind === "new_company" ? "Submit startup" : "Send report"}
      </button>
    </form>
  );
}
