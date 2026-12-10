import { expect, test } from "@playwright/test";
import { blockExternal, dialog, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await blockExternal(page);
});

test("start a workout, log sets with the plate calculator, finish, see it in history", async ({ page }) => {
  // Pull 1 opens with Barbell Row (a barbell main lift: top set + 2 back-offs).
  await openApp(page, "/training/workout?start=program&day=day-pull-1");

  const safety = dialog(page, "Before you start");
  await expect(safety).toBeVisible();
  await safety.getByRole("button", { name: "All set, start" }).click();
  await expect(safety).toBeHidden();

  await expect(page.getByText("Pull 1", { exact: true }).first()).toBeVisible();
  const row = page.getByRole("region", { name: "Barbell Row", exact: true });
  await expect(row).toBeVisible();

  // Plate calculator from the top set: 70 kg = 20 kg bar + 25 kg a side.
  await row.getByRole("button", { name: "Plate calculator, set Top" }).click();
  const calc = dialog(page, "Plate calculator");
  await expect(calc).toBeVisible();
  await calc.getByLabel(/weight in kg/i).fill("70");
  await calc.getByRole("button", { name: "Use 70 kg" }).click();
  await expect(calc).toBeHidden();
  await expect(row.getByLabel("Weight in kg, set Top")).toHaveValue("70");

  // Reps for the top set; back-offs take their targets.
  await row.getByLabel("Reps, set Top").fill("7");
  await row.getByLabel("Reps, set Top").blur();
  for (const label of ["Top", "B1", "B2"]) {
    await row.getByRole("button", { name: `Complete set ${label}` }).click();
    await expect(row.getByRole("button", { name: `Mark set ${label} not done` })).toBeVisible();
  }
  await expect(row.getByLabel("3 of 3 sets done")).toBeVisible();

  // Finish: the other exercises are not done, so the app asks first.
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  const confirm = dialog(page, "Finish workout?");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();

  await page.goto("/training/history");
  const entry = page.getByRole("link", { name: /Pull 1/ });
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page.getByRole("heading", { name: "Pull 1", level: 1 })).toBeVisible();
  await expect(page.getByText("Barbell Row").first()).toBeVisible();
});
