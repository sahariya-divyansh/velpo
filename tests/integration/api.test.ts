import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sqlClient } from "@/db/client";
import { cached, invalidateAll } from "@/lib/cache";
import { rateLimit } from "@/lib/rate-limit";
import { closeRedis } from "@/lib/redis";

process.env.DATABASE_URL ??= "postgres://velpo:velpo@localhost:5432/velpo";
process.env.REDIS_URL ??= "redis://localhost:6379";

const { GET: companies } = await import("@/app/api/companies/route");
const { GET: company } = await import("@/app/api/companies/[slug]/route");
const { GET: jobs } = await import("@/app/api/jobs/route");
const { GET: map } = await import("@/app/api/map/route");
const { GET: ac } = await import("@/app/api/autocomplete/route");

const req = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}`, ...headers } });
const noCtx = { params: Promise.resolve({}) } as never;

let r: Redis;

beforeAll(async () => {
  r = new Redis(process.env.REDIS_URL!);
  await invalidateAll(r);
  const [{ n }] = (await sqlClient()`select count(*)::int as n from jobs where status = 'open'`) as unknown as [{ n: number }];
  if (n < 60) throw new Error("integration API tests need synced jobs: run `pnpm worker:sync --force` first");
});

afterAll(async () => {
  await r.quit();
  await closeRedis();
  await sqlClient().end();
});

describe("GET /api/companies", () => {
  it("lists 20 companies with valuation labels and CDN cache headers", async () => {
    const res = await companies(req("/api/companies"), noCtx);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    const body = (await res.json()) as { items: Array<{ slug: string; valuation: { label: string } }> };
    expect(body.items).toHaveLength(20);
    expect(body.items.find((c) => c.slug === "discord")?.valuation.label).toBe("Undisclosed");
    expect(body.items.find((c) => c.slug === "figma")?.valuation.label).toBe("Undisclosed");
    expect(body.items.find((c) => c.slug === "harvey")?.valuation.label).toBe("$15.5B");
  });

  it("filters by bbox and returns 304 for a matching ETag", async () => {
    const res = await companies(req("/api/companies?bbox=-122.41,37.76,-122.40,37.77"), noCtx);
    const body = (await res.json()) as { items: Array<{ slug: string }> };
    expect(body.items.map((c) => c.slug).sort()).toEqual(["discord", "faire"]);
    const etag = res.headers.get("etag")!;
    const again = await companies(req("/api/companies?bbox=-122.41,37.76,-122.40,37.77", { "if-none-match": etag }), noCtx);
    expect(again.status).toBe(304);
  });

  it("rejects a malformed bbox", async () => {
    const res = await companies(req("/api/companies?bbox=1,2,3"), noCtx);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/companies/[slug]", () => {
  it("returns detail with valuation history and sources", async () => {
    const res = await company(req("/api/companies/anthropic"), { params: Promise.resolve({ slug: "anthropic" }) });
    const body = (await res.json()) as { valuations: Array<{ sourceUrl: string }>; valuation: { asOf: string }; openJobs: number };
    expect(res.status).toBe(200);
    expect(body.valuations).toHaveLength(2);
    expect(body.valuation.asOf).toBe("2026-05-28");
    expect(body.openJobs).toBeGreaterThan(0);
  });

  it("404s unknown and 400s invalid slugs", async () => {
    expect((await company(req("/x"), { params: Promise.resolve({ slug: "nope" }) })).status).toBe(404);
    expect((await company(req("/x"), { params: Promise.resolve({ slug: "Bad Slug!" }) })).status).toBe(400);
  });
});

describe("GET /api/jobs", () => {
  it("paginates with a cursor without duplicates or gaps", async () => {
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs: string = `/api/jobs?company=discord&limit=7${cursor ? `&cursor=${cursor}` : ""}`;
      const body = (await (await jobs(req(qs), noCtx)).json()) as { items: Array<{ id: string }>; nextCursor: string | null };
      for (const j of body.items) {
        expect(seen.has(j.id)).toBe(false);
        seen.add(j.id);
      }
      cursor = body.nextCursor;
      pages++;
    } while (cursor && pages < 50);
    const [{ n }] = (await sqlClient()`
      select count(*)::int as n from jobs j join companies c on c.id = j.company_id
      where c.slug = 'discord' and j.status = 'open'`) as unknown as [{ n: number }];
    expect(seen.size).toBe(n);
  });

  it("filters by title text and remote", async () => {
    const body = (await (await jobs(req("/api/jobs?q=engineer&limit=50"), noCtx)).json()) as { items: Array<{ title: string }> };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((j) => /engineer/i.test(j.title))).toBe(true);
    const remote = (await (await jobs(req("/api/jobs?remote=true&limit=50"), noCtx)).json()) as { items: Array<{ remote: boolean }> };
    expect(remote.items.every((j) => j.remote)).toBe(true);
  });

  it("treats LIKE wildcards in q literally", async () => {
    const body = (await (await jobs(req("/api/jobs?q=%25%25"), noCtx)).json()) as { items: unknown[] };
    expect(body.items).toHaveLength(0);
  });

  it("rejects bad cursor and limit", async () => {
    expect((await jobs(req("/api/jobs?cursor=abc"), noCtx)).status).toBe(400);
    expect((await jobs(req("/api/jobs?limit=500"), noCtx)).status).toBe(400);
  });
});

describe("GET /api/map and /api/autocomplete", () => {
  it("returns GeoJSON points", async () => {
    const body = (await (await map(req("/api/map"), noCtx)).json()) as { type: string; features: unknown[] };
    expect(body.type).toBe("FeatureCollection");
    expect(body.features).toHaveLength(20);
  });

  it("suggests companies first, then job titles", async () => {
    const body = (await (await ac(req("/api/autocomplete?q=no"), noCtx)).json()) as { items: Array<{ type: string; label: string }> };
    expect(body.items[0]).toMatchObject({ type: "company", label: "Notion" });
    const t = (await (await ac(req("/api/autocomplete?q=softw"), noCtx)).json()) as { items: Array<{ type: string }> };
    expect(t.items.length).toBeGreaterThan(0);
    expect(t.items.every((i) => i.type === "title")).toBe(true);
  });
});

describe("GET /api/health", () => {
  it("reports db, redis and job freshness", async () => {
    const { GET: health } = await import("@/app/api/health/route");
    const res = await health();
    const body = (await res.json()) as { db: string; jobs: { fresh: boolean; lastSuccessfulSync: string | null } };
    expect(res.status).toBe(200);
    expect(body.db).toBe("ok");
    expect(body.jobs.lastSuccessfulSync).toBeTruthy();
    expect(body.jobs.fresh).toBe(true);
  });

  it("adds request id and server timing to API responses", async () => {
    const res = await companies(req("/api/companies", { "x-request-id": "test-123" }), noCtx);
    expect(res.headers.get("x-request-id")).toBe("test-123");
    expect(res.headers.get("server-timing")).toMatch(/^app;dur=\d+/);
  });
});

describe("cache", () => {
  it("collapses concurrent misses into one load (stampede protection)", async () => {
    let loads = 0;
    const load = async () => {
      loads++;
      await new Promise((res) => setTimeout(res, 50));
      return 42;
    };
    const key = `test:stampede:${Date.now()}`;
    const out = await Promise.all(Array.from({ length: 50 }, () => cached(key, { ttl: 60, stale: 60 }, load, r)));
    expect(out.every((v) => v === 42)).toBe(true);
    expect(loads).toBe(1);
  });

  it("serves stale data when the loader fails", async () => {
    const key = `test:stale:${Date.now()}`;
    await cached(key, { ttl: 0, stale: 60 }, async () => "old", r);
    await new Promise((res) => setTimeout(res, 20));
    const v = await cached(key, { ttl: 0, stale: 60 }, async () => { throw new Error("db down"); }, r);
    expect(v).toBe("old");
  });

  it("falls back to the loader when Redis is unavailable", async () => {
    expect(await cached("test:noredis", { ttl: 60, stale: 60 }, async () => "direct", null)).toBe("direct");
  });
});

describe("rate limiting", () => {
  it("allows up to the limit then blocks within the window", async () => {
    const id = `test:${Date.now()}`;
    const now = Date.now();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit(id, 3, 60, r, now));
    expect(results.map((x) => x.ok)).toEqual([true, true, true, false]);
  });

  it("returns 429 with Retry-After from the API wrapper", async () => {
    const h = { "x-forwarded-for": "203.0.113.77" };
    let last: Response | undefined;
    for (let i = 0; i < 121; i++) last = await companies(req("/api/companies", h), noCtx);
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toBeTruthy();
  });
});
