import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { companyAtsBoards, jobs, syncRuns } from "@/db/schema";
import { contentHash, type NormalizedJob } from "@/domain/job";

const CHUNK = 500;

function chunks<T>(arr: T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

export type UpsertResult = { inserted: number; updated: number; unchanged: number };

/**
 * Idempotent: rows are keyed on (board_id, external_id). Unchanged rows (same
 * content hash, still open) only get last_seen_at bumped.
 */
export async function upsertJobs(db: Db, boardId: string, companyId: string, list: NormalizedJob[]): Promise<UpsertResult> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ externalId: jobs.externalId, hash: jobs.contentHash, status: jobs.status })
      .from(jobs)
      .where(eq(jobs.boardId, boardId));
    const byId = new Map(existing.map((e) => [e.externalId, e]));

    const toWrite: Array<typeof jobs.$inferInsert> = [];
    const unchanged: string[] = [];
    let inserted = 0;
    for (const j of list) {
      const hash = contentHash(j);
      const prev = byId.get(j.externalId);
      if (prev && prev.hash === hash && prev.status === "open") {
        unchanged.push(j.externalId);
        continue;
      }
      if (!prev) inserted++;
      toWrite.push({ companyId, boardId, ...j, contentHash: hash, status: "open", closedAt: null });
    }

    for (const part of chunks(toWrite)) {
      await tx
        .insert(jobs)
        .values(part)
        .onConflictDoUpdate({
          target: [jobs.boardId, jobs.externalId],
          set: {
            title: sql`excluded.title`,
            department: sql`excluded.department`,
            locationText: sql`excluded.location_text`,
            remote: sql`excluded.remote`,
            url: sql`excluded.url`,
            postedAt: sql`excluded.posted_at`,
            contentHash: sql`excluded.content_hash`,
            status: sql`'open'::job_status`,
            closedAt: sql`null`,
            lastSeenAt: sql`now()`,
            updatedAt: sql`now()`,
          },
        });
    }
    for (const part of chunks(unchanged)) {
      await tx
        .update(jobs)
        .set({ lastSeenAt: sql`now()` })
        .where(and(eq(jobs.boardId, boardId), inArray(jobs.externalId, part)));
    }
    return { inserted, updated: toWrite.length - inserted, unchanged: unchanged.length };
  });
}

/** Closes open jobs on the board that were not in the latest complete fetch. Call only after a successful fetch. */
export async function closeMissingJobs(db: Db, boardId: string, seenExternalIds: string[]): Promise<number> {
  const where = seenExternalIds.length
    ? and(eq(jobs.boardId, boardId), eq(jobs.status, "open"), notInArray(jobs.externalId, seenExternalIds))
    : and(eq(jobs.boardId, boardId), eq(jobs.status, "open"));
  const rows = await db
    .update(jobs)
    .set({ status: "closed", closedAt: sql`now()`, updatedAt: sql`now()` })
    .where(where)
    .returning({ id: jobs.id });
  return rows.length;
}

export async function countOpenJobs(db: Db, boardId: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(jobs)
    .where(and(eq(jobs.boardId, boardId), eq(jobs.status, "open")));
  return r?.n ?? 0;
}

export type BoardRow = {
  id: string;
  companyId: string;
  provider: "greenhouse" | "lever" | "ashby";
  boardSlug: string;
  lastSuccessAt: Date | null;
};

export async function listActiveBoards(db: Db): Promise<BoardRow[]> {
  return db
    .select({
      id: companyAtsBoards.id,
      companyId: companyAtsBoards.companyId,
      provider: companyAtsBoards.provider,
      boardSlug: companyAtsBoards.boardSlug,
      lastSuccessAt: companyAtsBoards.lastSuccessAt,
    })
    .from(companyAtsBoards)
    .where(eq(companyAtsBoards.active, true));
}

export async function startSyncRun(db: Db, boardId: string): Promise<string> {
  const [r] = await db.insert(syncRuns).values({ boardId }).returning({ id: syncRuns.id });
  if (!r) throw new Error("could not create sync run");
  return r.id;
}

export async function finishSyncRun(
  db: Db,
  runId: string,
  boardId: string,
  result: { ok: true; fetched: number; upserted: number; closed: number } | { ok: false; error: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(syncRuns)
      .set(
        result.ok
          ? { finishedAt: sql`now()`, ok: true, fetched: result.fetched, upserted: result.upserted, closed: result.closed }
          : { finishedAt: sql`now()`, ok: false, error: result.error.slice(0, 2000) },
      )
      .where(eq(syncRuns.id, runId));
    await tx
      .update(companyAtsBoards)
      .set(result.ok ? { lastSyncedAt: sql`now()`, lastSuccessAt: sql`now()` } : { lastSyncedAt: sql`now()` })
      .where(eq(companyAtsBoards.id, boardId));
  });
}
