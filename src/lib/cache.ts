import type Redis from "ioredis";
import { logger } from "./logger";
import { redis, whenReady } from "./redis";

export const CACHE_PREFIX = "velpo:c:";

type Envelope<T> = { v: T; fresh: number };

export type CacheOptions = {
  /** Seconds a value is considered fresh. */
  ttl: number;
  /** Extra seconds a stale value may be served while refreshing or when the source fails. */
  stale: number;
};

const inflight = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Read-through cache with stampede protection:
 * - in-process single-flight per key
 * - cross-instance Redis lock (SET NX PX) so one instance recomputes
 * - stale-while-revalidate: stale values are served while one caller refreshes
 * - serve stale when the loader fails; bypass Redis entirely when it is down
 */
export async function cached<T>(
  key: string,
  opts: CacheOptions,
  load: () => Promise<T>,
  client: Redis | null = redis(),
): Promise<T> {
  const fullKey = CACHE_PREFIX + key;
  const existing = inflight.get(fullKey) as Promise<T> | undefined;
  if (existing) return existing;
  const p = resolve(fullKey, opts, load, client).finally(() => inflight.delete(fullKey));
  inflight.set(fullKey, p);
  return p;
}

async function resolve<T>(key: string, opts: CacheOptions, load: () => Promise<T>, client: Redis | null): Promise<T> {
  if (!client || client.status !== "ready") return load();

  const hit = await safeGet<T>(client, key);
  const now = Date.now();
  if (hit && hit.fresh > now) return hit.v;

  const lockKey = `${key}:lock`;
  const gotLock = await safeLock(client, lockKey);

  if (hit) {
    // Stale: one caller refreshes in the background; everyone gets the stale value now.
    if (gotLock) void refresh(client, key, lockKey, opts, load).catch(() => {});
    return hit.v;
  }

  if (gotLock) return refresh(client, key, lockKey, opts, load);

  // Someone else is computing: wait briefly for their result, then fall back to loading ourselves.
  for (let i = 0; i < 10; i++) {
    await sleep(50);
    const v = await safeGet<T>(client, key);
    if (v) return v.v;
  }
  return load();
}

async function refresh<T>(client: Redis, key: string, lockKey: string, opts: CacheOptions, load: () => Promise<T>): Promise<T> {
  try {
    const v = await load();
    const env: Envelope<T> = { v, fresh: Date.now() + opts.ttl * 1000 };
    await client.set(key, JSON.stringify(env), "PX", (opts.ttl + opts.stale) * 1000).catch(() => {});
    return v;
  } catch (err) {
    const stale = await safeGet<T>(client, key);
    if (stale) {
      logger.warn({ key, err: err instanceof Error ? err.message : String(err) }, "loader failed; serving stale");
      return stale.v;
    }
    throw err;
  } finally {
    await client.del(lockKey).catch(() => {});
  }
}

async function safeGet<T>(client: Redis, key: string): Promise<Envelope<T> | null> {
  try {
    const raw = await client.get(key);
    return raw ? (JSON.parse(raw) as Envelope<T>) : null;
  } catch {
    return null;
  }
}

async function safeLock(client: Redis, lockKey: string): Promise<boolean> {
  try {
    return (await client.set(lockKey, "1", "PX", 5000, "NX")) === "OK";
  } catch {
    return true; // Redis hiccup: let this caller load rather than everyone waiting
  }
}

/** Deletes all cache entries (called after each job sync). */
export async function invalidateAll(client: Redis | null = redis()): Promise<number> {
  if (!client) return 0;
  if (!(await whenReady(client))) throw new Error("redis not ready");
  let cursor = "0";
  let n = 0;
  do {
    const [next, keys] = await client.scan(cursor, "MATCH", `${CACHE_PREFIX}*`, "COUNT", 500);
    cursor = next;
    if (keys.length) n += await client.unlink(...keys);
  } while (cursor !== "0");
  return n;
}
