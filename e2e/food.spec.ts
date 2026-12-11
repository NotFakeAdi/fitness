import { expect, test } from "@playwright/test";
import { blockExternal, createAndLogFood, dialog, openApp } from "./helpers";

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

test("edit and scale a saved preset from the mobile logging sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, "/food");
  await page.getByRole("button", { name: "Add food", exact: true }).click();
  await createAndLogFood(page, { name: "Preset oats", servingG: 100, kcal: 200, protein: 10, carbs: 20, fat: 5 }, 150);

  await page.getByRole("button", { name: "Save these entries as a preset" }).click();
  const form = dialog(page, "New preset");
  await form.getByPlaceholder("e.g. Usual breakfast").fill("Oats bowl");
  await form.getByRole("button", { name: "Save preset", exact: true }).click();
  await expect(form).toBeHidden();

  await page.getByRole("link", { name: "Meal presets", exact: false }).click();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  const log = dialog(page, "Oats bowl");
  await expect(log.getByTestId("preset-calories")).toHaveText("300");
  await log.getByRole("button", { name: "Increase portion" }).click();
  await expect(log.getByTestId("preset-calories")).toHaveText("450");
  await log.getByRole("button", { name: "Edit preset" }).click();

  const edit = dialog(page, "Edit preset");
  await edit.getByPlaceholder("e.g. Usual breakfast").fill("Protein oats bowl");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  const renamed = dialog(page, "Protein oats bowl");
  await renamed.getByRole("button", { name: "Increase portion" }).click();
  await renamed.getByRole("button", { name: "Log meal" }).click();
  await expect(renamed).toBeHidden();

  await page.getByRole("link", { name: "Diary", exact: true }).click();
  await expect(page.getByTestId("total-calories")).toHaveText("750");
});
