import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

type Opts = {
  /** Requests per window per IP (default window: 60 s). */
  rpm?: number;
  windowSec?: number;
  /** Route name for logs and the rate-limit bucket. */
  name: string;
  /** Skip the same-origin check for state-changing requests (e.g. RFC 8058 one-click unsubscribe from mail clients). */
  allowCrossSite?: boolean;
};

/**
 * CSRF defense for state-changing requests, on top of SameSite cookies: reject
 * browser requests whose Origin (or Sec-Fetch-Site) says they came from another site.
 */
export function sameOrigin(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return true;
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients; cookies aren't attached cross-site anyway
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host);
  } catch {
    return false;
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route: per-IP rate limit, structured access log, uniform JSON errors. */
export function api<C>(opts: Opts, handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    const started = Date.now();
    const ip = clientIp(req.headers);
    const rl = await rateLimit(`${opts.name}:${ip}`, opts.rpm ?? 120, opts.windowSec ?? 60);
    const rlHeaders = {
      "X-RateLimit-Limit": String(rl.limit),
      "X-RateLimit-Remaining": String(rl.remaining),
      "X-RateLimit-Reset": String(rl.resetSec),
    };
    let res: Response;
    if (!rl.ok) {
      res = errorJson(429, "rate_limited", "Too many requests", { ...rlHeaders, "Retry-After": String(rl.resetSec) });
    } else if (!opts.allowCrossSite && !sameOrigin(req)) {
      res = errorJson(403, "cross_site", "Cross-site requests are not allowed");
    } else {
      try {
        res = await handler(req, ctx);
      } catch (err) {
        if (err instanceof ApiError) res = errorJson(err.status, err.code, err.message);
        else if (err instanceof z.ZodError) res = errorJson(400, "invalid_request", err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        else {
          logger.error({ route: opts.name, err: err instanceof Error ? err.message : String(err) }, "unhandled api error");
          res = errorJson(500, "internal", "Internal error");
        }
      }
      for (const [k, v] of Object.entries(rlHeaders)) res.headers.set(k, v);
    }
    const ms = Date.now() - started;
    const requestId = req.headers.get("x-request-id") ?? req.headers.get("x-vercel-id") ?? randomUUID();
    res.headers.set("X-Request-Id", requestId);
    res.headers.set("Server-Timing", `app;dur=${ms}`);
    const log = { route: opts.name, method: req.method, status: res.status, ms, requestId };
    if (res.status >= 500 || ms > 1000) logger.warn(log, "request");
    else logger.info(log, "request");
    return res;
  };
}

export function errorJson(status: number, code: string, message: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/**
 * JSON response with a strong ETag and CDN caching: `sMaxAge` at the edge, then
 * stale-while-revalidate so the CDN keeps serving during refreshes or outages.
 */
export function cachedJson(req: Request, data: unknown, sMaxAge: number, swr = 86_400): Response {
  const body = JSON.stringify(data);
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}, stale-if-error=${swr}`,
    ETag: etag,
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers });
}

/** Parses URL search params with a Zod schema (unknown params are ignored). */
export function query<S extends z.ZodTypeAny>(req: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return schema.parse(params);
}
