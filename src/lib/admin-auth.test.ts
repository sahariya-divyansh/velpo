import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

beforeAll(() => {
  process.env.APP_SECRET = "x".repeat(40);
  process.env.ADMIN_PASSWORD = "correct-horse-battery";
});

describe("admin session tokens", async () => {
  const { createSessionToken, verifySessionToken, checkAdminPassword, isAdminRequest, SESSION_TTL_SEC } = await import("./admin-auth");

  it("verifies a fresh token and rejects it after expiry", () => {
    const now = Date.now();
    const t = createSessionToken(now);
    expect(verifySessionToken(t, now)).toBe(true);
    expect(verifySessionToken(t, now + (SESSION_TTL_SEC + 1) * 1000)).toBe(false);
  });

  it("rejects tampered or malformed tokens", () => {
    const t = createSessionToken();
    const [exp, sig] = t.split(".");
    expect(verifySessionToken(`${Number(exp) + 9999}.${sig}`)).toBe(false);
    expect(verifySessionToken(`${exp}.${sig}x`)).toBe(false);
    expect(verifySessionToken("garbage")).toBe(false);
    expect(verifySessionToken(undefined)).toBe(false);
  });

  it("rejects tokens signed with another secret", () => {
    const t = createSessionToken();
    process.env.APP_SECRET = "y".repeat(40);
    expect(verifySessionToken(t)).toBe(false);
    process.env.APP_SECRET = "x".repeat(40);
  });

  it("checks the password and disables login when it is unset or short", () => {
    expect(checkAdminPassword("correct-horse-battery")).toBe(true);
    expect(checkAdminPassword("wrong")).toBe(false);
    process.env.ADMIN_PASSWORD = "short";
    expect(checkAdminPassword("short")).toBe(false);
    process.env.ADMIN_PASSWORD = "correct-horse-battery";
  });

  it("reads the session from a request cookie header", () => {
    const t = createSessionToken();
    expect(isAdminRequest(new Request("http://x", { headers: { cookie: `a=1; velpo_admin=${t}` } }))).toBe(true);
    expect(isAdminRequest(new Request("http://x"))).toBe(false);
  });
});
