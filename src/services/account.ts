import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alerts, companies, jobs, savedJobs } from "@/db/schema";
import { hmac, safeEqual } from "@/lib/secrets";

export const MAX_ALERTS = 10;
export const MAX_SAVED = 500;

export class AccountError extends Error {
  constructor(public readonly code: "not_found" | "limit", message: string) {
    super(message);
  }
}

// ---------- Saved jobs ----------

export async function saveJob(db: Db, userId: string, jobId: string): Promise<void> {
  const [job] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, jobId));
  if (!job) throw new AccountError("not_found", "Job not found");
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(savedJobs).where(eq(savedJobs.userId, userId));
  if (n >= MAX_SAVED) throw new AccountError("limit", `You can save up to ${MAX_SAVED} jobs`);
  await db.insert(savedJobs).values({ userId, jobId }).onConflictDoNothing();
}

export async function unsaveJob(db: Db, userId: string, jobId: string): Promise<void> {
  await db.delete(savedJobs).where(and(eq(savedJobs.userId, userId), eq(savedJobs.jobId, jobId)));
}

export async function savedJobIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db.select({ id: savedJobs.jobId }).from(savedJobs).where(eq(savedJobs.userId, userId));
  return rows.map((r) => r.id);
}

export type SavedJob = {
  id: string; title: string; url: string; locationText: string | null; status: "open" | "closed";
  company: { slug: string; name: string }; savedAt: string;
};

export async function listSavedJobs(db: Db, userId: string): Promise<SavedJob[]> {
  const rows = await db
    .select({
      id: jobs.id, title: jobs.title, url: jobs.url, locationText: jobs.locationText, status: jobs.status,
      slug: companies.slug, name: companies.name, savedAt: savedJobs.createdAt,
    })
    .from(savedJobs)
    .innerJoin(jobs, eq(jobs.id, savedJobs.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(eq(savedJobs.userId, userId))
    .orderBy(desc(savedJobs.createdAt));
  return rows.map((r) => ({
    id: r.id, title: r.title, url: r.url, locationText: r.locationText, status: r.status,
    company: { slug: r.slug, name: r.name }, savedAt: new Date(r.savedAt).toISOString(),
  }));
}

// ---------- Alerts ----------

export type AlertInput = { company?: string; q?: string; remote?: boolean };

export async function createAlert(db: Db, userId: string, input: AlertInput): Promise<string> {
  let companyId: string | null = null;
  if (input.company) {
    const [c] = await db.select({ id: companies.id }).from(companies).where(eq(companies.slug, input.company));
    if (!c) throw new AccountError("not_found", "Company not found");
    companyId = c.id;
  }
  const query = input.q?.trim() || null;
  if (!companyId && !query) throw new AccountError("not_found", "Choose a company or a search");

  const existing = await db
    .select({ id: alerts.id })
    .from(alerts)
    .where(
      and(
        eq(alerts.userId, userId),
        eq(alerts.active, true),
        companyId ? eq(alerts.companyId, companyId) : sql`${alerts.companyId} is null`,
        query ? sql`lower(${alerts.query}) = lower(${query})` : sql`${alerts.query} is null`,
        eq(alerts.remoteOnly, !!input.remote),
      ),
    );
  if (existing[0]) return existing[0].id;

  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(alerts)
    .where(and(eq(alerts.userId, userId), eq(alerts.active, true)));
  if (n >= MAX_ALERTS) throw new AccountError("limit", `You can have up to ${MAX_ALERTS} alerts. Delete one first.`);

  const [row] = await db.insert(alerts).values({ userId, companyId, query, remoteOnly: !!input.remote }).returning({ id: alerts.id });
  return row!.id;
}

export type AlertView = { id: string; company: { slug: string; name: string } | null; query: string | null; remoteOnly: boolean; lastSentAt: string | null };

export async function listAlerts(db: Db, userId: string): Promise<AlertView[]> {
  const rows = await db
    .select({ id: alerts.id, query: alerts.query, remoteOnly: alerts.remoteOnly, lastSentAt: alerts.lastSentAt, slug: companies.slug, name: companies.name })
    .from(alerts)
    .leftJoin(companies, eq(companies.id, alerts.companyId))
    .where(and(eq(alerts.userId, userId), eq(alerts.active, true)))
    .orderBy(desc(alerts.createdAt));
  return rows.map((r) => ({
    id: r.id,
    company: r.slug && r.name ? { slug: r.slug, name: r.name } : null,
    query: r.query,
    remoteOnly: r.remoteOnly,
    lastSentAt: r.lastSentAt ? new Date(r.lastSentAt).toISOString() : null,
  }));
}

export async function deleteAlert(db: Db, userId: string, alertId: string): Promise<boolean> {
  const rows = await db.delete(alerts).where(and(eq(alerts.id, alertId), eq(alerts.userId, userId))).returning({ id: alerts.id });
  return rows.length > 0;
}

/** Unsubscribe links don't require sign-in: `<alertId>.<hmac>` proves the link came from us. */
export function unsubscribeToken(alertId: string): string {
  return `${alertId}.${hmac(alertId, "unsubscribe").slice(0, 32)}`;
}

export async function unsubscribe(db: Db, token: string): Promise<boolean> {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/.test(id) || !safeEqual(sig, hmac(id, "unsubscribe").slice(0, 32))) return false;
  await db.update(alerts).set({ active: false }).where(eq(alerts.id, id));
  return true;
}

export function describeAlert(a: { company: { name: string } | null; query: string | null; remoteOnly: boolean }): string {
  const parts = [a.query ? `“${a.query}” roles` : "New roles", a.company ? `at ${a.company.name}` : "at SF startups"];
  if (a.remoteOnly) parts.push("(remote)");
  return parts.join(" ");
}
