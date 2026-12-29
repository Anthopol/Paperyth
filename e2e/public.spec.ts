import { expect, test, type Page } from "@playwright/test";

/** True when the app has Supabase keys (otherwise pages show the setup notice). */
async function configured(page: Page) {
  await page.goto("/sign-in");
  return !(await page.getByText("isn't connected to Supabase yet").isVisible());
}

test.describe("public pages", () => {
  test("home explains the product and links to sign-in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("review of real papers");
    await expect(page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("skip link is the first tab stop and targets the main content", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(page.locator("#main")).toHaveCount(1);
  });

  test("offline page", async ({ page }) => {
    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("installable: manifest, icons and service worker are served", async ({ request }) => {
    const m = await request.get("/manifest.webmanifest");
    expect(m.ok()).toBe(true);
    const json = await m.json();
    expect(json).toMatchObject({ name: "Paperyth", display: "standalone" });
    for (const icon of json.icons as { src: string }[]) {
      expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    }
    const sw = await request.get("/sw.js");
    expect(sw.ok()).toBe(true);
    expect(sw.headers()["content-type"]).toContain("javascript");
  });

  test("pricing does not exist while payments are off", async ({ request }) => {
    expect((await request.get("/pricing")).status()).toBe(404);
  });

  test("billing webhook refuses unsigned calls", async ({ request }) => {
    const r = await request.post("/api/billing/webhook/paystack", { data: { event: "charge.success", data: {} } });
    expect([401, 404]).toContain(r.status()); // 404 when no Paystack key is set
  });
});

test.describe("signed out (needs Supabase keys)", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!(await configured(page)), "Supabase isn't configured");
  });

  test("sign-in offers magic link", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  });

  test("app pages redirect to sign-in and keep the destination", async ({ page }) => {
    await page.goto("/library");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Flibrary/);
  });

  test("API routes answer 401 JSON", async ({ request }) => {
    const r = await request.get("/api/library");
    expect(r.status()).toBe(401);
    expect(await r.json()).toMatchObject({ error: "unauthorized" });
  });

  test("an unknown public page is a 404", async ({ page }) => {
    const r = await page.goto("/r/does-not-exist-000000");
    expect(r?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  });

  test("admin is invisible to signed-out users", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/sign-in/);
  });
});
