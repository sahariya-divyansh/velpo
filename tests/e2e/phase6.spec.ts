import { expect, test } from "@playwright/test";

test.describe("SEO", () => {
  test("robots and sitemap list company pages and hide admin", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/companies/anthropic</loc>");
    expect((sitemap.match(/<loc>/g) ?? []).length).toBeGreaterThanOrEqual(23);
  });

  test("company page has canonical URL, Open Graph and Organization JSON-LD", async ({ page }) => {
    await page.goto("/companies/figma");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/companies\/figma$/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Figma/);
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
    expect(ld).toMatchObject({ "@type": "Organization", name: "Figma", address: { addressLocality: "San Francisco" } });
  });

  test("home lists companies as crawlable links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('a.row[href="/companies/openai"]')).toBeVisible();
  });
});

test.describe("report an error", () => {
  // Fresh client IP per test so repeated local runs don't hit the 5-per-hour submission limit.
  test.beforeEach(async ({ page }) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 254) + 1).join(".")}` });
  });

  test("user reports an error from a company page", async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "form flow covered on desktop; avoids rate-limit sharing");
    await page.goto("/companies/notion");
    await page.getByRole("link", { name: "Report an error" }).click();
    await expect(page.getByRole("heading", { name: "Report an error on Notion" })).toBeVisible();
    await page.getByLabel("What’s wrong?").selectOption("address");
    await page.getByLabel("Details").fill("E2E test: the suite number is missing from the address.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByRole("status")).toContainText("Thanks, we got it");
  });

  test("validation errors are shown inline", async ({ page }, info) => {
    test.skip(info.project.name === "mobile");
    await page.goto("/submit");
    await page.getByLabel("Company name").fill("Example Co");
    await page.getByLabel("Website").fill("https://example.com");
    await page.getByLabel("Source links").fill("not-a-url");
    await page.getByRole("button", { name: "Submit startup" }).click();
    await expect(page.locator("form").getByRole("alert")).toBeVisible();
  });
});
