import { expect, test } from "@playwright/test";
import { blockExternal } from "./helpers";

/**
 * Auth smoke tests. The public pages always render. The redirect checks need a
 * configured Supabase project (without it proxy.ts passes every request
 * through), so they only run with E2E_SUPABASE=1.
 */
const withSupabase = process.env.E2E_SUPABASE === "1";

test.beforeEach(async ({ page }) => {
  await blockExternal(page);
});

test("the landing page renders with a heading and a sign-in link", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.ok()).toBe(true);
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(page.locator('a[href^="/login"]').first()).toBeAttached();
});

test("the login page renders", async ({ page }) => {
  const res = await page.goto("/login");
  expect(res?.ok()).toBe(true);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test.describe("signed out redirects", () => {
  test.skip(!withSupabase, "Set E2E_SUPABASE=1 with Supabase configured to run the redirect checks.");

  for (const path of ["/dashboard", "/admin"]) {
    test(`${path} sends a signed-out visitor to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login(\?|$)/);
    });
  }
});

test("landing Features and Privacy links work at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Page" });
  await nav.getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(/#features$/);
  await expect(page.getByRole("heading", { name: "What you can track" })).toBeInViewport();
  await nav.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/#privacy$/);
  await expect(page.getByRole("heading", { name: "Your data stays yours" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
