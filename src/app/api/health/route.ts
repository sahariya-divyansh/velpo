import { redis } from "@/lib/redis";
import { pingDb } from "@/repositories/read";

export const dynamic = "force-dynamic";

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/** Liveness + dependency check. Redis is optional (the app degrades to DB-only). */
export async function GET(): Promise<Response> {
  const started = Date.now();
  const [db, cache] = await Promise.allSettled([
    withTimeout(pingDb(), 2000),
    (async () => {
      const c = redis();
      if (!c) return "disabled";
      await withTimeout(c.ping(), 500);
      return "ok";
    })(),
  ]);
  const body = {
    status: db.status === "fulfilled" ? "ok" : "degraded",
    db: db.status === "fulfilled" ? "ok" : "down",
    redis: cache.status === "fulfilled" ? cache.value : "down",
    ms: Date.now() - started,
  };
  return Response.json(body, { status: db.status === "fulfilled" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
