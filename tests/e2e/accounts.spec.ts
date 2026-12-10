import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearInbox, signInLinkFor } from "./mailpit";

const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 254) + 1).join(".")}`;

/** The fixed admin address hits the 3-links-per-15-min limit on repeated runs; clear its recent tokens (test DB only). */
async function resetLoginThrottle(email: string) {
  const sql = postgres(process.env.DATABASE_URL ?? "postgres://velpo:velpo@localhost:5432/velpo", { max: 1 });
  try {
    await sql`delete from login_tokens where email = ${email.toLowerCase()}`;
  } finally {
    await sql.end();
  }
}

// Each run uses fresh addresses and a fresh client IP (sign-in requests are rate limited per IP).
const run = Date.now().toString(36);

async function signIn(page: Page, email: string, next = "/account") {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("Check your email");
  await page.goto(await signInLinkFor(email));
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe("accounts", () => {
  test.skip(({ isMobile }) => isMobile, "account flows run on desktop");
  test.beforeAll(async () => {
    await clearInbox();
  });

  test("sign in by email link, save a job, set an alert, sign out", async ({ page }) => {
    const email = `seeker-${run}@example.com`;
    await signIn(page, email);
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

    // Save the first Notion job from the explorer.
    await page.goto("/?company=notion");
    const save = page.locator(".job").first().getByRole("button", { name: /^Save / });
    await save.click();
    await expect(page.locator(".job").first().getByRole("button", { name: /^Unsave / })).toHaveAttribute("aria-pressed", "true");

    // Company alert.
    await page.getByRole("button", { name: "Email me new roles at Notion" }).click();
    await expect(page.getByText("Alert set.")).toBeVisible();

    await page.goto("/account");
    await expect(page.locator(".job").first()).toContainText("Notion");
    await expect(page.getByText("New roles at Notion")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/); // signOut redirects home once the session is gone
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login\?next=(%2F|\/)account/);
  });

  test("a sign-in link works only once", async ({ page }) => {
    const email = `once-${run}@example.com`;
    await signIn(page, email);
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    const link = await signInLinkFor(email);
    await page.context().clearCookies();
    await page.goto(link);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("expired or was already used");
  });

  test("signed-out visitors are asked to sign in to save", async ({ page }) => {
    await page.goto("/?company=figma");
    await expect(page.locator(".job").first().getByRole("link", { name: /^Sign in to save/ })).toBeVisible();
  });
});

test.describe("admin", () => {
  test.skip(({ isMobile }) => isMobile, "admin flows run on desktop");

  test("admin pages need an admin account", async ({ page, request }) => {
    expect((await request.get("/api/admin/export")).status()).toBe(401);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin/);
    await signIn(page, `notadmin-${run}@example.com`, "/admin");
    await expect(page).toHaveURL(/\/account\?error=not_admin/);
  });

  test("admin reviews and rejects a reported error", async ({ page }) => {
    const admin = (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();
    test.skip(!admin, "ADMIN_EMAILS not set");
    // A report to review.
    await resetLoginThrottle(admin!);
    await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
    const name = `E2E Robotics ${run}`;
    const created = await page.request.post("/api/submissions", {
      headers: { "x-forwarded-for": randomIp() },
      data: { kind: "new_company", name, website: "https://example.com", sourceUrls: ["https://example.com/about"] },
    });
    expect(created.status()).toBe(201);
    await signIn(page, admin!, "/admin");
    await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
    await page.getByRole("link", { name: `New startup: ${name}` }).click();
    await expect(page.getByLabel("Slug (URL)")).toHaveValue(`e2e-robotics-${run}`);
    await page.getByLabel("Note").last().fill("e2e cleanup");
    await page.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByRole("status")).toHaveText("Rejected.");
  });
});
