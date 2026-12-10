import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog, companies, submissions } from "@/db/schema";

export type SubmissionRow = typeof submissions.$inferSelect & { companySlug: string | null; companyName: string | null };

export async function insertSubmission(db: Db, row: typeof submissions.$inferInsert): Promise<string> {
  const [r] = await db.insert(submissions).values(row).returning({ id: submissions.id });
  if (!r) throw new Error("insert failed");
  return r.id;
}

/** Same sender + same payload in the last 24h: treat as a duplicate. */
export async function hasRecentDuplicate(db: Db, ipHash: string, payload: unknown): Promise<boolean> {
  const rows = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.ipHash, ipHash), gt(submissions.createdAt, sql`now() - interval '24 hours'`), sql`${submissions.payload} = ${JSON.stringify(payload)}::jsonb`))
    .limit(1);
  return rows.length > 0;
}

export async function listSubmissions(db: Db, status: "pending" | "approved" | "rejected" | "spam", limit = 100): Promise<SubmissionRow[]> {
  return db
    .select({
      id: submissions.id, kind: submissions.kind, status: submissions.status, companyId: submissions.companyId, payload: submissions.payload,
      contactEmail: submissions.contactEmail, ipHash: submissions.ipHash, reviewNote: submissions.reviewNote, reviewedAt: submissions.reviewedAt,
      createdAt: submissions.createdAt, companySlug: companies.slug, companyName: companies.name,
    })
    .from(submissions)
    .leftJoin(companies, eq(companies.id, submissions.companyId))
    .where(eq(submissions.status, status))
    .orderBy(desc(submissions.createdAt))
    .limit(limit);
}

export async function getSubmission(db: Db, id: string): Promise<SubmissionRow | null> {
  const [r] = await db
    .select({
      id: submissions.id, kind: submissions.kind, status: submissions.status, companyId: submissions.companyId, payload: submissions.payload,
      contactEmail: submissions.contactEmail, ipHash: submissions.ipHash, reviewNote: submissions.reviewNote, reviewedAt: submissions.reviewedAt,
      createdAt: submissions.createdAt, companySlug: companies.slug, companyName: companies.name,
    })
    .from(submissions)
    .leftJoin(companies, eq(companies.id, submissions.companyId))
    .where(eq(submissions.id, id));
  return r ?? null;
}

export async function countPending(db: Db): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(submissions).where(eq(submissions.status, "pending"));
  return r?.n ?? 0;
}

export async function writeAudit(db: Db, entry: typeof auditLog.$inferInsert): Promise<void> {
  await db.insert(auditLog).values(entry);
}
