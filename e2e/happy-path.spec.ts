import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * The whole flow with real free APIs: idea → plan → papers → curate → synthesis → listen/quiz → library.
 *
 * Needs a signed-in session saved once (magic link can't be automated):
 *   npx playwright codegen --save-storage=e2e/.auth/user.json http://localhost:3000/sign-in
 * Sign in, close the window, then: E2E_STORAGE_STATE=e2e/.auth/user.json npm run test:e2e
 * It uses one research of the account's daily allowance.
 */
const STATE = process.env.E2E_STORAGE_STATE;

test.describe("happy path (signed in)", () => {
  test.skip(!STATE || !existsSync(STATE), "set E2E_STORAGE_STATE to a saved signed-in session");
  test.use({ storageState: STATE && existsSync(STATE) ? STATE : undefined });
  test.describe.configure({ mode: "serial" });

  test("idea → cited synthesis → library", async ({ page, isMobile }) => {
    test.skip(isMobile, "the long flow runs once, on desktop");
    test.setTimeout(20 * 60_000);
    const topic = `Provenance research and the restitution of Benin bronzes (e2e ${Date.now().toString(36)})`;

    await page.goto("/research/new");
    await page.locator("#topic").fill(topic);
    await page.getByRole("button", { name: "Find papers" }).click();
    await expect(page).toHaveURL(/\/research\/[0-9a-f-]{36}/, { timeout: 30_000 });

    // The plan auto-continues after 10 s; then search, ranking and the curate board.
    const write = page.getByRole("button", { name: "Write synthesis" });
    await expect(write).toBeVisible({ timeout: 6 * 60_000 });
    await expect(write).toBeEnabled();
    await write.click();

    // Notes, outline and sections are written step by step (pauses on free-quota limits resume automatically).
    const citation = page.locator("a[data-citation]").first();
    await expect(citation).toBeVisible({ timeout: 15 * 60_000 });
    // Every citation points at a paper in the collection.
    const ids = await page.locator("a[data-citation]").evaluateAll((els) => els.map((e) => e.getAttribute("data-paper-id") || e.getAttribute("data-document-id")));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every(Boolean)).toBe(true);

    await expect(page.getByRole("button", { name: /Listen/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Quiz/ }).or(page.getByRole("button", { name: /Quiz/ }))).toBeVisible();

    await page.goto(`/library?q=${encodeURIComponent("e2e")}`);
    await expect(page.getByText(topic.slice(0, 40)).first()).toBeVisible({ timeout: 30_000 });
  });

  test("settings: usage meters and security", async ({ page }) => {
    await page.goto("/settings/usage");
    await expect(page.getByRole("heading", { name: "Your limits" })).toBeVisible();
    await expect(page.getByRole("meter").first()).toBeVisible();
    await page.goto("/settings/security");
    await expect(page.getByText(/passkey|authenticator/i).first()).toBeVisible();
  });
});
