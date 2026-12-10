import type { Db } from "@/db/client";
import type { AtsAdapter, AtsProvider, FetchFn } from "@/ingestion/adapter";
import { logger as rootLogger, type Logger } from "@/lib/logger";
import { drain, PriorityQueue } from "@/lib/priority-queue";
import {
  closeMissingJobs, countOpenJobs, finishSyncRun, listActiveBoards, startSyncRun, upsertJobs, type BoardRow,
} from "@/repositories/jobs";

/** An empty response for a board that had at least this many open jobs is treated as suspect: nothing gets closed. */
export const EMPTY_GUARD_MIN_OPEN = 5;

export type SyncDeps = {
  db: Db;
  adapters: Record<AtsProvider, AtsAdapter>;
  fetchFn?: FetchFn;
  logger?: Logger;
};

export type BoardSyncResult =
  | { ok: true; boardId: string; fetched: number; inserted: number; updated: number; closed: number; skippedClose: boolean }
  | { ok: false; boardId: string; error: string };

export async function syncBoard(deps: SyncDeps, board: BoardRow): Promise<BoardSyncResult> {
  const log = (deps.logger ?? rootLogger).child({ board: board.boardSlug, provider: board.provider });
  const runId = await startSyncRun(deps.db, board.id);
  const started = Date.now();
  let fetched;
  try {
    fetched = await deps.adapters[board.provider].fetchJobs(board.boardSlug, deps.fetchFn);
  } catch (err) {
    // Fetch failed: keep existing jobs as they are (serve stale), never close anything.
    const error = err instanceof Error ? err.message : String(err);
    await finishSyncRun(deps.db, runId, board.id, { ok: false, error });
    log.warn({ err: error, ms: Date.now() - started }, "board fetch failed; keeping stale jobs");
    return { ok: false, boardId: board.id, error };
  }

  const up = await upsertJobs(deps.db, board.id, board.companyId, fetched);
  let closed = 0;
  let skippedClose = false;
  if (fetched.length === 0 && (await countOpenJobs(deps.db, board.id)) >= EMPTY_GUARD_MIN_OPEN) {
    skippedClose = true;
    log.warn("empty response for a board with open jobs; not closing");
  } else {
    closed = await closeMissingJobs(deps.db, board.id, fetched.map((j) => j.externalId));
  }
  await finishSyncRun(deps.db, runId, board.id, {
    ok: true, fetched: fetched.length, upserted: up.inserted + up.updated, closed,
  });
  log.info({ fetched: fetched.length, ...up, closed, skippedClose, ms: Date.now() - started }, "board synced");
  return { ok: true, boardId: board.id, fetched: fetched.length, ...up, closed, skippedClose };
}

/** Never-synced boards first, then the ones whose last success is oldest. */
export function boardPriority(b: Pick<BoardRow, "lastSuccessAt">): number {
  return b.lastSuccessAt ? b.lastSuccessAt.getTime() : 0;
}

export async function syncAll(
  deps: SyncDeps,
  opts: { concurrency?: number; minIntervalMs?: number; now?: number } = {},
): Promise<BoardSyncResult[]> {
  const { concurrency = 4, minIntervalMs = 0, now = Date.now() } = opts;
  const q = new PriorityQueue<BoardRow>();
  for (const b of await listActiveBoards(deps.db)) {
    if (b.lastSuccessAt && now - b.lastSuccessAt.getTime() < minIntervalMs) continue;
    q.push(b, boardPriority(b));
  }
  const results: BoardSyncResult[] = [];
  await drain(q, concurrency, async (b) => {
    results.push(await syncBoard(deps, b));
  });
  return results;
}
