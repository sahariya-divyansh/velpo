import { redis } from "@/lib/redis";
import { lastSuccessfulSync, pingDb } from "@/repositories/read";

export const dynamic = "force-dynamic";

/** Jobs older than this are flagged so uptime monitors can alert on a stuck sync. */
const STALE_AFTER_HOURS = 13; // two missed 6-hour runs

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/**
 * Liveness + dependency + freshness check for uptime monitoring.
 * 503 only when the DB is down (the app cannot serve). Redis down or stale
 * jobs report "degraded" with 200, because the app still serves.
 */
export async function GET(): Promise<Response> {
  const started = Date.now();
  const [db, cache, sync] = await Promise.allSettled([
    withTimeout(pingDb(), 2000),
    (async () => {
      const c = redis();
      if (!c) return "disabled";
      await withTimeout(c.ping(), 500);
      return "ok";
    })(),
    withTimeout(lastSuccessfulSync(), 2000),
  ]);
  const lastSync = sync.status === "fulfilled" ? sync.value : null;
  const ageHours = lastSync ? (Date.now() - new Date(lastSync).getTime()) / 3_600_000 : null;
  const jobsFresh = ageHours !== null && ageHours < STALE_AFTER_HOURS;
  const dbOk = db.status === "fulfilled";
  const redisState = cache.status === "fulfilled" ? cache.value : "down";

  const body = {
    status: !dbOk ? "down" : redisState === "down" || !jobsFresh ? "degraded" : "ok",
    db: dbOk ? "ok" : "down",
    redis: redisState,
    jobs: { lastSuccessfulSync: lastSync, ageHours: ageHours === null ? null : Number(ageHours.toFixed(2)), fresh: jobsFresh },
    ms: Date.now() - started,
  };
  return Response.json(body, { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
