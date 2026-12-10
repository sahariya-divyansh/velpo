import { expect, test } from "@playwright/test";

test.describe("explorer", () => {
  test("lists companies server-side and renders the map", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Velpo" })).toBeVisible();
    const rows = page.locator(".row");
    await expect(rows).toHaveCount(20);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 15_000 });
  });

  test("autocomplete picks a company and shows sourced valuation", async ({ page }) => {
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search companies and roles" });
    await box.fill("harv");
    await page.getByRole("option", { name: /Harvey/ }).click();
    await expect(page.getByRole("heading", { name: "Harvey", level: 2 })).toBeVisible();
    await expect(page.getByTestId("valuation")).toHaveText("$15.5B");
    await expect(page.getByRole("link", { name: "Source", exact: true })).toHaveAttribute("href", /harvey\.ai/);
    await expect(page).toHaveURL(/company=harvey/);
    await expect(page.locator(".job").first()).toBeVisible();
  });

  test("keyboard: search a role and page through results", async ({ page }) => {
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search companies and roles" });
    await box.fill("engineer");
    await expect(page.getByRole("listbox")).toBeVisible();
    await box.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await expect(box).toHaveValue("engineer");
    await box.press("Enter");
    await expect(page.getByRole("heading", { name: /Roles matching/ })).toBeVisible();
    const jobs = page.locator(".job");
    await expect(jobs).toHaveCount(20);
    await page.getByRole("button", { name: "Show more jobs" }).click();
    await expect(jobs).toHaveCount(40);
  });

  test("filters narrow the list", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Public", exact: true }).click();
    await expect(page.locator(".row")).toHaveCount(2);
    await expect(page.locator(".row").first()).toContainText("Public company");
  });

  test("undisclosed valuations are labelled, never invented", async ({ page }) => {
    await page.goto("/?company=discord");
    await expect(page.getByRole("heading", { name: "Discord", level: 2 })).toBeVisible();
    await expect(page.getByTestId("valuation")).toHaveText("Undisclosed");
  });

  test("no horizontal scroll", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("company page (ISR)", () => {
  test("renders with metadata and job list", async ({ page }) => {
    const res = await page.goto("/companies/notion");
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/Notion: .* in San Francisco \| Velpo/);
    await expect(page.getByRole("heading", { name: "Notion", level: 1 })).toBeVisible();
    await expect(page.getByText("Valuation history")).toBeVisible();
  });

  test("unknown company returns 404", async ({ page }) => {
    const res = await page.goto("/companies/not-a-real-company");
    expect(res?.status()).toBe(404);
  });
});
