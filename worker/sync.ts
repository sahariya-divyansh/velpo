/**
 * Ingestion worker entrypoint (separate process from the web app).
 * Usage: pnpm worker:sync [--force]
 * Exit code 1 if more than half the boards failed, so CI surfaces outages.
 */
import { db, sqlClient } from "@/db/client";
import { adapters } from "@/ingestion/registry";
import { invalidateAll } from "@/lib/cache";
import { pruneEvents } from "@/repositories/analytics";
import { runAlertDigests } from "@/services/alert-digest";
import { pruneAuth } from "@/services/auth";
import { closeRedis } from "@/lib/redis";
import { createLogger } from "@/lib/logger";
import { syncAll } from "@/services/sync";

const logger = createLogger("velpo-worker");

const LOCK_KEY = 727_001; // pg advisory lock id: prevents overlapping runs

async function main(): Promise<number> {
  const sql = sqlClient();
  const [lock] = await sql`select pg_try_advisory_lock(${LOCK_KEY}) as ok`;
  if (!lock?.ok) {
    logger.warn("another sync is running; exiting");
    return 0;
  }
  try {
    const force = process.argv.includes("--force");
    const results = await syncAll(
      { db: db(), adapters, logger },
      { concurrency: Number(process.env.SYNC_CONCURRENCY ?? 4), minIntervalMs: force ? 0 : 60 * 60 * 1000 },
    );
    const failed = results.filter((r) => !r.ok).length;
    logger.info({ boards: results.length, failed }, "sync finished");
    if (results.some((r) => r.ok)) await afterSync();
    await pruneEvents(db()).catch((err: unknown) => logger.warn({ err: String(err) }, "analytics prune failed"));
    await pruneAuth(db()).catch((err: unknown) => logger.warn({ err: String(err) }, "auth prune failed"));
    if (!process.argv.includes("--no-alerts")) {
      const digest = await runAlertDigests(db(), { logger });
      logger.info(digest, "alert digests");
    }
    return results.length > 0 && failed / results.length > 0.5 ? 1 : 0;
  } finally {
    await sql`select pg_advisory_unlock(${LOCK_KEY})`;
  }
}

/** Clear Redis directly, then ask the web app to regenerate ISR pages (if configured). */
async function afterSync(): Promise<void> {
  try {
    const cleared = await invalidateAll();
    logger.info({ cleared }, "cache invalidated");
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "cache invalidation failed");
  }
  const site = process.env.SITE_URL;
  const secret = process.env.REVALIDATE_SECRET;
  if (!site || !secret) return;
  try {
    const res = await fetch(new URL("/api/revalidate", site), {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(10_000),
    });
    logger.info({ status: res.status }, "revalidate called");
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "revalidate call failed");
  }
}

main()
  .then(async (code) => {
    await closeRedis();
    await sqlClient().end();
    process.exit(code);
  })
  .catch(async (err: unknown) => {
    logger.error({ err }, "sync crashed");
    await sqlClient().end({ timeout: 1 });
    process.exit(1);
  });
