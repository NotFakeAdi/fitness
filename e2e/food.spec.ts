import { expect, test } from "@playwright/test";
import { blockExternal, createAndLogFood, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await blockExternal(page);
});

test("log a custom food and the daily totals update and persist", async ({ page }) => {
  await openApp(page, "/food");
  await expect(page.getByRole("heading", { name: "Food", level: 1 })).toBeVisible();
  await expect(page.getByTestId("total-calories")).toHaveText("–");

  // 200 kcal / 10 P / 20 C / 5 F per 100 g, log 150 g.
  await createAndLogFood(page, { name: "E2E Test Oats", servingG: 100, kcal: 200, protein: 10, carbs: 20, fat: 5 }, 150);

  const expectTotals = async () => {
    await expect(page.getByTestId("total-calories")).toHaveText("300");
    await expect(page.getByTestId("total-protein")).toHaveText("15");
    await expect(page.getByTestId("total-carbs")).toHaveText("30");
    await expect(page.getByTestId("total-fat")).toHaveText("7.5");
    await expect(page.getByText("E2E Test Oats").first()).toBeVisible();
  };
  await expectTotals();

  await page.reload();
  await expect(page.getByTestId("app-booting")).toHaveCount(0);
  await expectTotals();
});
