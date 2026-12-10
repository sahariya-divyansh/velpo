import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { companies, submissions } from "@/db/schema";
import { CompanyInput } from "@/domain/company";
import type { SubmissionInput } from "@/domain/submission";
import { invalidateAll } from "@/lib/cache";
import { logger } from "@/lib/logger";
import { ipHash } from "@/lib/secrets";
import { upsertCompany } from "@/repositories/companies";
import { getSubmission, hasRecentDuplicate, insertSubmission, writeAudit } from "@/repositories/submissions";
import { insertEvent } from "@/repositories/analytics";

export class SubmissionError extends Error {
  constructor(public readonly code: "unknown_company" | "not_pending" | "not_found", message: string) {
    super(message);
  }
}

export type SubmitResult = { status: "received" | "duplicate" | "discarded"; id?: string };

/** Stores a public submission for review. Honeypot hits are silently discarded (bots see success). */
export async function submit(db: Db, input: SubmissionInput, ip: string): Promise<SubmitResult> {
  if (input.website2) return { status: "discarded" };
  const { website2: _hp, contactEmail, ...payload } = input;
  void _hp;
  const hash = ipHash(ip);

  let companyId: string | null = null;
  if (input.kind === "correction") {
    const [c] = await db.select({ id: companies.id }).from(companies).where(eq(companies.slug, input.companySlug));
    if (!c) throw new SubmissionError("unknown_company", "That company isn’t on Velpo");
    companyId = c.id;
  }

  if (await hasRecentDuplicate(db, hash, payload)) return { status: "duplicate" };
  const id = await insertSubmission(db, { kind: input.kind, companyId, payload, contactEmail: contactEmail ?? null, ipHash: hash });
  await insertEvent(db, { name: "submission", path: input.kind }).catch(() => {});
  logger.info({ submission: id, kind: input.kind }, "submission received");
  return { status: "received", id };
}

/**
 * Approve: applies the admin-verified company record (validated with the same
 * schema as seed data, so every valuation and address keeps its source) and
 * closes the submission, atomically, with an audit entry.
 */
export async function approveSubmission(db: Db, id: string, company: unknown, actor: string, note?: string): Promise<string> {
  const input = CompanyInput.parse(company);
  const slug = await db.transaction(async (tx) => {
    const sub = await getSubmission(tx as unknown as Db, id);
    if (!sub) throw new SubmissionError("not_found", "Submission not found");
    if (sub.status !== "pending") throw new SubmissionError("not_pending", "Submission was already reviewed");
    const [before] = await tx.select().from(companies).where(eq(companies.slug, input.slug));
    const companyId = await upsertCompany(tx as unknown as Db, input, { overwrite: true });
    await tx
      .update(submissions)
      .set({ status: "approved", reviewedAt: sql`now()`, reviewNote: note ?? null, companyId })
      .where(eq(submissions.id, id));
    await writeAudit(tx as unknown as Db, {
      actor, action: before ? "company.update" : "company.create", entity: "company", entityId: input.slug,
      before: before ? { ...before, location: undefined } : null, after: input,
    });
    await writeAudit(tx as unknown as Db, { actor, action: "submission.approve", entity: "submission", entityId: id, after: { note } });
    return input.slug;
  });
  await invalidateAll().catch(() => {});
  return slug;
}

export async function rejectSubmission(db: Db, id: string, status: "rejected" | "spam", actor: string, note?: string): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(submissions)
      .set({ status, reviewedAt: sql`now()`, reviewNote: note ?? null })
      .where(sql`${submissions.id} = ${id} and ${submissions.status} = 'pending'`)
      .returning({ id: submissions.id });
    if (rows.length === 0) throw new SubmissionError("not_pending", "Submission was already reviewed or doesn’t exist");
    await writeAudit(tx as unknown as Db, { actor, action: `submission.${status}`, entity: "submission", entityId: id, after: { note } });
  });
}
