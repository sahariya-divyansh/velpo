import type Redis from "ioredis";
import { redis } from "./redis";

export type RateLimitResult = { ok: boolean; limit: number; remaining: number; resetSec: number };

const memory = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window limiter: Redis INCR + PEXPIRE shared across instances, with an
 * in-memory per-instance fallback when Redis is unavailable.
 */
export async function rateLimit(
  id: string,
  limit: number,
  windowSec: number,
  client: Redis | null = redis(),
  now = Date.now(),
): Promise<RateLimitResult> {
  const windowStart = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  const resetSec = Math.max(1, Math.ceil((windowStart + windowSec * 1000 - now) / 1000));
  const key = `velpo:rl:${id}:${windowStart}`;

  let count: number;
  if (client && client.status === "ready") {
    try {
      const res = await client.multi().incr(key).pexpire(key, windowSec * 1000).exec();
      count = Number(res?.[0]?.[1] ?? 0);
    } catch {
      count = memoryIncr(key, windowStart + windowSec * 1000, now);
    }
  } else {
    count = memoryIncr(key, windowStart + windowSec * 1000, now);
  }
  return { ok: count <= limit, limit, remaining: Math.max(0, limit - count), resetSec };
}

function memoryIncr(key: string, resetAt: number, now: number): number {
  if (memory.size > 10_000) for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
  const e = memory.get(key);
  if (!e || e.resetAt <= now) {
    memory.set(key, { count: 1, resetAt });
    return 1;
  }
  e.count++;
  return e.count;
}

/** Client IP from the platform proxy header (first hop), falling back to a shared bucket. */
export function clientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  const first = fwd?.split(",")[0]?.trim();
  return first || headers.get("x-real-ip") || "unknown";
}
