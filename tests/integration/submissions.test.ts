import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

process.env.DATABASE_URL ??= "postgres://velpo:velpo@localhost:5432/velpo";
process.env.APP_SECRET ??= "integration-test-secret-0123456789abcdef";
process.env.ADMIN_EMAILS = "admin@test.velpo";
delete process.env.REDIS_URL; // exercise the no-Redis path (memory rate limiter)

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { db, sqlClient } = await import("@/db/client");
const { seedCompanies } = await import("@/services/seed");
const { approveSubmission, rejectSubmission, submit, SubmissionError } = await import("@/services/submissions");
const { exportCompanies } = await import("@/repositories/companies");
const { signInAs } = await import("./helpers");
const { POST: postSubmission } = await import("@/app/api/submissions/route");
const { POST: postEvent } = await import("@/app/api/events/route");
const { GET: exportRoute } = await import("@/app/api/admin/export/route");

const raw = JSON.parse(readFileSync("data/companies.json", "utf8")) as Array<{ slug: string; address: string }>;
const noCtx = {} as never;
let ipSeq = 0;
const nextIp = () => `198.51.100.${++ipSeq}`;
const json = (path: string, body: unknown, ip = nextIp(), headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip, ...headers },
    body: JSON.stringify(body),
  });

const correction = (msg: string) => ({ kind: "correction", companySlug: "notion", field: "address", message: msg });

beforeAll(async () => {
  await seedCompanies(db(), raw);
  await sqlClient()`delete from submissions`;
  await sqlClient()`delete from analytics_events`;
});

afterAll(async () => {
  // Restore any company rows changed by approval tests.
  await seedCompanies(db(), raw, { overwrite: true });
  await sqlClient()`delete from submissions`;
  await sqlClient()`delete from analytics_events`;
  await sqlClient().end();
});

describe("POST /api/submissions", () => {
  it("stores a correction for review", async () => {
    const res = await postSubmission(json("/api/submissions", correction("Notion moved floors in the Monadnock building.")), noCtx);
    expect(res.status).toBe(201);
    const [row] = await sqlClient()`select kind, status, ip_hash from submissions order by created_at desc limit 1`;
    expect(row).toMatchObject({ kind: "correction", status: "pending" });
    expect(String(row!.ip_hash)).not.toContain("198.51.100"); // IP is never stored in clear
  });

  it("404s an unknown company and 400s invalid input", async () => {
    const r1 = await postSubmission(json("/api/submissions", { ...correction("A long enough message here."), companySlug: "nope-co" }), noCtx);
    expect(r1.status).toBe(404);
    const r2 = await postSubmission(json("/api/submissions", { kind: "new_company", name: "X" }), noCtx);
    expect(r2.status).toBe(400);
  });

  it("rejects non-JSON and oversize bodies", async () => {
    const r = await postSubmission(
      new Request("http://localhost/api/submissions", { method: "POST", headers: { "content-type": "text/plain", "x-forwarded-for": nextIp() }, body: "hi" }),
      noCtx,
    );
    expect(r.status).toBe(415);
    const big = await postSubmission(json("/api/submissions", { ...correction("x".repeat(20)), message: "y".repeat(9000) }), noCtx);
    expect(big.status).toBe(413);
  });

  it("rate limits to 5 per hour per IP", async () => {
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await postSubmission(json("/api/submissions", correction(`Distinct report number ${i} with details.`), ip), noCtx)).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it("silently discards honeypot hits and dedupes repeats", async () => {
    const before = (await sqlClient()`select count(*)::int as n from submissions`)[0]!.n as number;
    expect(await submit(db(), { ...correction("Bot text that is long enough."), website2: "x" } as never, "203.0.113.9")).toEqual({ status: "discarded" });
    const input = correction("Exactly the same report twice in a row.") as never;
    expect((await submit(db(), input, "203.0.113.10")).status).toBe("received");
    expect((await submit(db(), input, "203.0.113.10")).status).toBe("duplicate");
    const after = (await sqlClient()`select count(*)::int as n from submissions`)[0]!.n as number;
    expect(after - before).toBe(1);
  });
});

describe("review", () => {
  it("approve applies a validated company update with audit trail", async () => {
    const r = await submit(db(), correction("Address should include the suite number.") as never, "203.0.113.20");
    const current = (await exportCompanies(db())).find((c) => c.slug === "notion")!;
    const updated = { ...current, address: "685 Market St, Suite 100, San Francisco, CA 94105" };
    await approveSubmission(db(), r.id!, updated, "test-admin", "verified");

    const [c] = await sqlClient()`select address from companies where slug = 'notion'`;
    expect(c!.address).toBe(updated.address);
    const [s] = await sqlClient()`select status, review_note from submissions where id = ${r.id!}`;
    expect(s).toMatchObject({ status: "approved", review_note: "verified" });
    const audit = await sqlClient()`select action from audit_log where entity_id in ('notion', ${r.id!}) order by id desc limit 2`;
    expect(audit.map((a) => a.action).sort()).toEqual(["company.update", "submission.approve"]);

    await expect(approveSubmission(db(), r.id!, updated, "test-admin")).rejects.toBeInstanceOf(SubmissionError);
  });

  it("refuses a valuation without a source and changes nothing", async () => {
    const r = await submit(db(), correction("Valuation is outdated, see the new round.") as never, "203.0.113.21");
    const current = (await exportCompanies(db())).find((c) => c.slug === "discord")!;
    const bad = { ...current, valuations: [{ amountUsd: 1e9, asOf: "2026-01-01", kind: "primary_round", round: null, sourceUrl: "" }] };
    await expect(approveSubmission(db(), r.id!, bad, "test-admin")).rejects.toBeInstanceOf(ZodError);
    const [v] = await sqlClient()`select count(*)::int as n from valuations v join companies c on c.id = v.company_id where c.slug = 'discord'`;
    expect(v!.n).toBe(0);
    const [s] = await sqlClient()`select status from submissions where id = ${r.id!}`;
    expect(s!.status).toBe("pending");
  });

  it("reject and spam close a submission once", async () => {
    const r = await submit(db(), correction("This one will be rejected by review.") as never, "203.0.113.22");
    await rejectSubmission(db(), r.id!, "spam", "test-admin");
    await expect(rejectSubmission(db(), r.id!, "rejected", "test-admin")).rejects.toBeInstanceOf(SubmissionError);
  });

  it("re-seeding does not overwrite admin edits unless forced", async () => {
    await sqlClient()`update companies set name = 'Notion Labs' where slug = 'notion'`;
    await seedCompanies(db(), raw);
    expect((await sqlClient()`select name from companies where slug = 'notion'`)[0]!.name).toBe("Notion Labs");
    await seedCompanies(db(), raw, { overwrite: true });
    expect((await sqlClient()`select name from companies where slug = 'notion'`)[0]!.name).toBe("Notion");
  });
});

describe("POST /api/events", () => {
  it("stores anonymous events and only the referrer host", async () => {
    await postEvent(json("/api/events", { name: "page_view", path: "/", referrer: "https://www.google.com/search?q=velpo" }), noCtx);
    await postEvent(json("/api/events", { name: "company_view", slug: "anthropic" }), noCtx);
    const rows = await sqlClient()`select name, slug, referrer_host from analytics_events where name in ('page_view', 'company_view') order by id`;
    expect(rows.map((r) => [r.name, r.slug, r.referrer_host])).toEqual([
      ["page_view", null, "google.com"],
      ["company_view", "anthropic", null],
    ]);
  });

  it("honors Do Not Track and ignores unknown events", async () => {
    const before = (await sqlClient()`select count(*)::int as n from analytics_events`)[0]!.n as number;
    const r1 = await postEvent(json("/api/events", { name: "page_view" }, nextIp(), { dnt: "1" }), noCtx);
    const r2 = await postEvent(json("/api/events", { name: "hack", slug: "x" }), noCtx);
    expect([r1.status, r2.status]).toEqual([204, 204]);
    expect((await sqlClient()`select count(*)::int as n from analytics_events`)[0]!.n).toBe(before);
  });
});

describe("GET /api/admin/export", () => {
  it("requires an admin session", async () => {
    const anon = await exportRoute(new Request("http://localhost/api/admin/export"), noCtx);
    expect(anon.status).toBe(401);
    const user = await signInAs("someone@test.velpo");
    const notAdmin = await exportRoute(new Request("http://localhost/api/admin/export", { headers: { cookie: `velpo_session=${user}` } }), noCtx);
    expect(notAdmin.status).toBe(401);
    const admin = await signInAs("admin@test.velpo");
    const ok = await exportRoute(new Request("http://localhost/api/admin/export", { headers: { cookie: `velpo_session=${admin}` } }), noCtx);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as unknown[];
    expect(body).toHaveLength(20);
  });
});
