/**
 * Ingestion worker entrypoint (separate process from the web app).
 * Usage: pnpm worker:sync [--force]
 * Exit code 1 if more than half the boards failed, so CI surfaces outages.
 */
import { db, sqlClient } from "@/db/client";
import { adapters } from "@/ingestion/registry";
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
    return results.length > 0 && failed / results.length > 0.5 ? 1 : 0;
  } finally {
    await sql`select pg_advisory_unlock(${LOCK_KEY})`;
  }
}

main()
  .then(async (code) => {
    await sqlClient().end();
    process.exit(code);
  })
  .catch(async (err: unknown) => {
    logger.error({ err }, "sync crashed");
    await sqlClient().end({ timeout: 1 });
    process.exit(1);
  });
