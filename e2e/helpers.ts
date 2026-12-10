import { expect, type Page } from "@playwright/test";

/** Never reach Open Food Facts (or anything else off-site) from a test. */
export async function blockExternal(page: Page) {
  await page.route(/^https?:\/\/(world|search)\.openfoodfacts\.org\//, (route) => route.abort());
}

/** Open a page and wait until the app has bootstrapped its local database (seed included). */
export async function openApp(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId("app-booting")).toHaveCount(0, { timeout: 60_000 });
}

/** The topmost open sheet / dialog. */
export const dialog = (page: Page, name?: string | RegExp) =>
  name === undefined ? page.getByRole("dialog").last() : page.getByRole("dialog", { name });

/**
 * Create a custom food from the food diary's search panel and log a quantity of it in grams.
 * Nutrients are per `servingG` grams.
 */
export async function createAndLogFood(
  page: Page,
  food: { name: string; servingG: number; kcal: number; protein: number; carbs: number; fat: number },
  loggedG: number,
) {
  await page.getByRole("button", { name: "New food" }).first().click();

  const form = dialog(page, "New food");
  await expect(form).toBeVisible();
  await form.getByLabel("Name", { exact: false }).first().fill(food.name);
  await form.getByLabel("Serving quantity").fill(String(food.servingG));
  await form.getByLabel("Serving unit").selectOption("g");
  await form.getByLabel("Calories").fill(String(food.kcal));
  await form.getByLabel("Protein").fill(String(food.protein));
  await form.getByLabel("Carbs").fill(String(food.carbs));
  await form.getByLabel("Fat", { exact: false }).first().fill(String(food.fat));
  await form.getByRole("button", { name: "Save food" }).click();
  await expect(form).toBeHidden();

  // Saving opens the log sheet for the new food.
  const log = dialog(page, food.name);
  await expect(log).toBeVisible();
  await log.getByLabel("Unit").selectOption("g");
  await log.getByLabel("Quantity").fill(String(loggedG));
  await log.getByRole("button", { name: /^Log/ }).click();
  await expect(log).toBeHidden();
}
