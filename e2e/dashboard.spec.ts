import { expect, test } from "@playwright/test";
import { blockExternal, openApp } from "./helpers";

test("Home uses the sidebar-aligned grid on wide screens and prioritizes quick logging on mobile", async ({ page }) => {
  await blockExternal(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openApp(page, "/dashboard");

  const heading = page.getByRole("heading", { level: 1 });
  const sidebar = page.locator("aside").filter({ has: page.getByRole("navigation", { name: "Main", exact: true }) });
  const quickLog = page.getByRole("region", { name: "Quick log" });
  const nutrition = page.getByRole("heading", { name: "Nutrition", exact: true });
  await expect(quickLog.getByRole("button", { name: "Log cardio" })).toBeVisible();

  const nav = (await sidebar.boundingBox())!;
  const title = (await heading.boundingBox())!;
  expect(title.x - (nav.x + nav.width)).toBeGreaterThanOrEqual(16);
  expect(title.x - (nav.x + nav.width)).toBeLessThanOrEqual(40);
  expect((await nutrition.boundingBox())!.y).toBeLessThan((await quickLog.boundingBox())!.y);

  await page.setViewportSize({ width: 2560, height: 1080 });
  await expect(sidebar).toBeVisible();
  const wideNav = (await sidebar.boundingBox())!;
  const wideMain = (await page.getByRole("main").boundingBox())!;
  expect(wideNav.x).toBe(0);
  expect(wideMain.width).toBeGreaterThan(1800);
  expect(wideMain.x - wideNav.width).toBeCloseTo(2560 - (wideMain.x + wideMain.width), 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(2560);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toBeHidden();
  expect((await quickLog.boundingBox())!.y).toBeLessThan((await nutrition.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await quickLog.getByRole("button", { name: "Log cardio" }).click();
  await expect(page.getByRole("dialog", { name: "Log cardio" })).toBeVisible();
});

test("Data & backup and other app pages use Training’s centered workspace", async ({ page }) => {
  await blockExternal(page);
  await page.setViewportSize({ width: 2560, height: 1080 });
  await openApp(page, "/training");
  await expect(page.getByRole("heading", { name: "Training", level: 1 })).toBeVisible();
  const trainingMain = (await page.getByRole("main").boundingBox())!;

  for (const [route, heading] of [
    ["/profile/data", "Data & backup"],
    ["/food", "Food"],
  ]) {
    await openApp(page, route);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    const main = (await page.getByRole("main").boundingBox())!;
    expect(main.x).toBeCloseTo(trainingMain.x, 0);
    expect(main.width).toBeCloseTo(trainingMain.width, 0);
    const sidebar = (await page.getByRole("complementary").filter({ has: page.getByRole("navigation", { name: "Main", exact: true }) }).boundingBox())!;
    expect(main.x - (sidebar.x + sidebar.width)).toBeCloseTo(2560 - (main.x + main.width), 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(2560);
  }
});
