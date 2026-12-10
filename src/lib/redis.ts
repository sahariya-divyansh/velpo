import Redis from "ioredis";
import { logger } from "./logger";

declare global {
  var __velpoRedis: Redis | null | undefined;
}

/**
 * Shared Redis client, or null when REDIS_URL is unset. Fails fast (no offline
 * queue, short command timeout) so callers can fall back to the database.
 */
export function redis(): Redis | null {
  if (globalThis.__velpoRedis !== undefined) return globalThis.__velpoRedis;
  const url = process.env.REDIS_URL;
  if (!url) {
    globalThis.__velpoRedis = null;
    return null;
  }
  const client = new Redis(url, {
    lazyConnect: false,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 300,
    connectTimeout: 1000,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  let lastLog = 0;
  client.on("error", (err) => {
    if (Date.now() - lastLog > 30_000) {
      lastLog = Date.now();
      logger.warn({ err: err.message }, "redis error");
    }
  });
  globalThis.__velpoRedis = client;
  return client;
}

/** Resolves true once the client is ready (or false after `ms`). For scripts that need Redis right away. */
export function whenReady(client: Redis, ms = 2000): Promise<boolean> {
  if (client.status === "ready") return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      client.off("ready", onReady);
      resolve(false);
    }, ms);
    const onReady = () => {
      clearTimeout(t);
      resolve(true);
    };
    client.once("ready", onReady);
  });
}

export async function closeRedis(): Promise<void> {
  const c = globalThis.__velpoRedis;
  globalThis.__velpoRedis = undefined;
  if (c) await c.quit().catch(() => c.disconnect());
}
