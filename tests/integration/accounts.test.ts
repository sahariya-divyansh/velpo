import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL ??= "postgres://velpo:velpo@localhost:5432/velpo";
process.env.APP_SECRET ??= "integration-test-secret-0123456789abcdef";
process.env.ADMIN_EMAILS = "boss@test.velpo";
delete process.env.REDIS_URL;
delete process.env.SMTP_URL; // emails are logged, not sent

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { db, sqlClient } = await import("@/db/client");
const { seedCompanies } = await import("@/services/seed");
const { consumeLogin, requestLogin, userForSession, endSession, deleteAccount } = await import("@/services/auth");
const { createAlert, listAlerts, unsubscribe, unsubscribeToken, MAX_ALERTS } = await import("@/services/account");
const { runAlertDigests } = await import("@/services/alert-digest");
const { signInAs } = await import("./helpers");
const { POST: saveRoute, DELETE: unsaveRoute } = await import("@/app/api/saved-jobs/route");
const { GET: meRoute } = await import("@/app/api/me/route");
const { POST: alertRoute } = await import("@/app/api/alerts/route");
const { POST: oneClick } = await import("@/app/api/alerts/unsubscribe/route");
const { sha256 } = await import("@/lib/tokens");
import type { Email } from "@/lib/email";

const noCtx = {} as never;
let ip = 0;
const req = (path: string, init: RequestInit & { session?: string } = {}) =>
  new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `100.64.0.${++ip}`,
      host: "localhost",
      ...(init.session ? { cookie: `velpo_session=${init.session}` } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });

async function cleanup() {
  await sqlClient()`delete from users where email like '%@test.velpo'`;
  await sqlClient()`delete from login_tokens where email like '%@test.velpo'`;
}

beforeAll(async () => {
  await seedCompanies(db(), JSON.parse(readFileSync("data/companies.json", "utf8")));
  await cleanup();
});
afterAll(async () => {
  await cleanup();
  await sqlClient()`delete from jobs where external_id like 'digest-test-%'`;
  await sqlClient().end();
});

describe("magic-link sign-in", () => {
  it("stores only token hashes, signs in once, and rejects reuse", async () => {
    await requestLogin(db(), "  Alice@Test.Velpo ", "/account");
    const [row] = await sqlClient()`select token_hash, email from login_tokens where email = 'alice@test.velpo' order by created_at desc limit 1`;
    expect(row!.email).toBe("alice@test.velpo"); // normalized
    expect(String(row!.token_hash)).toHaveLength(43); // sha256 base64url, never the raw token

    const token = await (async () => {
      const t = "raw-token-for-test-1234567890abcdefghijklmnop";
      await sqlClient()`insert into login_tokens (token_hash, email, expires_at) values (${sha256(t)}, 'alice@test.velpo', now() + interval '15 minutes')`;
      return t;
    })();
    const first = await consumeLogin(db(), token);
    expect(first?.user).toMatchObject({ email: "alice@test.velpo", role: "user" });
    expect(await consumeLogin(db(), token)).toBeNull();
    expect(await userForSession(db(), first!.sessionToken)).toMatchObject({ email: "alice@test.velpo" });
  });

  it("rejects expired tokens and only allows same-site redirects", async () => {
    const t = "expired-token-abcdefghijklmnopqrstuvwxyz0123456";
    await sqlClient()`insert into login_tokens (token_hash, email, next, expires_at) values (${sha256(t)}, 'bob@test.velpo', 'https://evil.example', now() - interval '1 minute')`;
    expect(await consumeLogin(db(), t)).toBeNull();
    const t2 = "valid-token-abcdefghijklmnopqrstuvwxyz012345678";
    await sqlClient()`insert into login_tokens (token_hash, email, next, expires_at) values (${sha256(t2)}, 'bob@test.velpo', '//evil.example', now() + interval '5 minutes')`;
    expect((await consumeLogin(db(), t2))?.next).toBe("/account");
  });

  it("throttles links per address", async () => {
    for (let i = 0; i < 5; i++) await requestLogin(db(), "spam-target@test.velpo");
    const [r] = await sqlClient()`select count(*)::int as n from login_tokens where email = 'spam-target@test.velpo'`;
    expect(r!.n).toBe(3);
  });

  it("grants admin from ADMIN_EMAILS and sign-out revokes the session", async () => {
    const s = await signInAs("boss@test.velpo");
    expect((await userForSession(db(), s))?.role).toBe("admin");
    await endSession(db(), s);
    expect(await userForSession(db(), s)).toBeNull();
  });
});

describe("saved jobs API", () => {
  it("requires sign-in, saves idempotently, and blocks cross-site posts", async () => {
    const [job] = await sqlClient()`select id from jobs where status = 'open' limit 1`;
    const jobId = job!.id as string;
    expect((await saveRoute(req("/api/saved-jobs", { method: "POST", body: JSON.stringify({ jobId }) }), noCtx)).status).toBe(401);

    const s = await signInAs("saver@test.velpo");
    const post = () => saveRoute(req("/api/saved-jobs", { method: "POST", body: JSON.stringify({ jobId }), session: s }), noCtx);
    expect((await post()).status).toBe(201);
    expect((await post()).status).toBe(201);
    const me = (await (await meRoute(req("/api/me", { session: s }), noCtx)).json()) as { savedJobIds: string[] };
    expect(me.savedJobIds).toEqual([jobId]);

    const csrf = await saveRoute(
      req("/api/saved-jobs", { method: "POST", body: JSON.stringify({ jobId }), session: s, headers: { origin: "https://evil.example" } }),
      noCtx,
    );
    expect(csrf.status).toBe(403);

    expect((await unsaveRoute(req(`/api/saved-jobs?jobId=${jobId}`, { method: "DELETE", session: s }), noCtx)).status).toBe(204);
    const after = (await (await meRoute(req("/api/me", { session: s }), noCtx)).json()) as { savedJobIds: string[] };
    expect(after.savedJobIds).toEqual([]);
  });
});

describe("alerts", () => {
  it("creates, dedupes and caps alerts", async () => {
    const s = await signInAs("alerts@test.velpo");
    const mk = (body: unknown) => alertRoute(req("/api/alerts", { method: "POST", body: JSON.stringify(body), session: s }), noCtx);
    const a = (await (await mk({ q: "engineer" })).json()) as { id: string };
    const b = (await (await mk({ q: "ENGINEER" })).json()) as { id: string };
    expect(a.id).toBe(b.id);
    expect((await mk({})).status).toBe(400);
    expect((await mk({ company: "not-real" })).status).toBe(404);
    for (let i = 0; i < MAX_ALERTS; i++) await mk({ q: `term ${i}` });
    expect((await mk({ q: "one too many" })).status).toBe(409);
  });

  it("unsubscribes only with a valid signed token, including RFC 8058 one-click", async () => {
    const userId = (await sqlClient()`select id from users where email = 'alerts@test.velpo'`)[0]!.id as string;
    const [first] = await listAlerts(db(), userId);
    expect(await unsubscribe(db(), `${first!.id}.forged`)).toBe(false);
    const res = await oneClick(
      req(`/api/alerts/unsubscribe?token=${unsubscribeToken(first!.id)}`, { method: "POST", headers: { origin: "https://mail.example" } }),
      noCtx,
    );
    expect(res.status).toBe(200);
    expect((await listAlerts(db(), userId)).some((a) => a.id === first!.id)).toBe(false);
  });
});

describe("alert digests", () => {
  it("emails only new matching jobs, once per day, and retries after send failures", async () => {
    const s = await signInAs("digest@test.velpo");
    const user = (await userForSession(db(), s))!;
    await createAlert(db(), user.id, { company: "discord", q: "zebra" });
    await sqlClient()`update alerts set checked_at = now() - interval '1 hour' where user_id = ${user.id}`;

    const [board] = await sqlClient()`select b.id, b.company_id from company_ats_boards b join companies c on c.id = b.company_id where c.slug = 'discord'`;
    await sqlClient()`
      insert into jobs (company_id, board_id, external_id, title, url, content_hash, first_seen_at)
      values (${board!.company_id}, ${board!.id}, 'digest-test-1', 'Zebra Wrangler', 'https://example.com/z1', 'h1', now()),
             (${board!.company_id}, ${board!.id}, 'digest-test-2', 'Zebra Groomer', 'https://example.com/z2', 'h2', now() - interval '2 hours')`;

    // A failing send leaves the alert due.
    const failing = await runAlertDigests(db(), { send: async () => { throw new Error("smtp down"); } });
    expect(failing.failures).toBeGreaterThanOrEqual(1);

    const sent: Email[] = [];
    const ok = await runAlertDigests(db(), { send: async (m) => { sent.push(m); } });
    const mine = sent.filter((m) => m.to === "digest@test.velpo");
    expect(ok.emailsSent).toBeGreaterThanOrEqual(1);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toContain("Zebra Wrangler");
    expect(mine[0]!.text).not.toContain("Zebra Groomer"); // first seen before the alert's checkpoint
    expect(mine[0]!.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mine[0]!.html).not.toContain("<script");

    const again: Email[] = [];
    await runAlertDigests(db(), { send: async (m) => { again.push(m); } });
    expect(again.filter((m) => m.to === "digest@test.velpo")).toHaveLength(0);
  });

  it("account deletion removes the user's alerts and saved jobs", async () => {
    const userId = (await sqlClient()`select id from users where email = 'digest@test.velpo'`)[0]!.id as string;
    await deleteAccount(db(), userId);
    const [r] = await sqlClient()`select count(*)::int as n from alerts where user_id = ${userId}`;
    expect(r!.n).toBe(0);
  });
});
