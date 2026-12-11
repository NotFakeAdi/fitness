import { expect, test } from "@playwright/test";
import { blockExternal, dialog, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await blockExternal(page);
});

test("a fresh device has no programme; choose a split, then run a workout", async ({ page }) => {
  // New installs start blank: no programme until the user picks one.
  await openApp(page, "/training");
  await expect(page.getByText("No programme yet").first()).toBeVisible();
  await page.getByRole("button", { name: "Choose a split" }).first().click();

  const picker = dialog(page, "Choose a split");
  await expect(picker).toBeVisible();
  await picker.getByRole("radio", { name: "6 days a week" }).click();
  await picker.getByRole("radio", { name: "Push / Pull / Legs ×2" }).click();
  await picker.getByRole("button", { name: "Use this split" }).click();
  await expect(picker).toBeHidden();

  // Pull A opens with Barbell Row (a barbell main lift: top set + back-offs).
  await page.getByRole("button", { name: "Change day", exact: true }).click();
  await page.getByRole("radio", { name: "Pull A", exact: true }).click();
  await page.getByRole("link", { name: "Start Pull A" }).click();

  const safety = dialog(page, "Safety check");
  await expect(safety).toBeVisible();
  await safety.getByRole("button", { name: "Start", exact: true }).click();
  await expect(safety).toBeHidden();

  await expect(page.getByText("Pull A", { exact: true }).first()).toBeVisible();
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

  // A new programme starts in calibration week: no start weights, one back-off set.
  await row.getByLabel("Reps, set Top").fill("7");
  await row.getByLabel("Reps, set Top").blur();
  await row.getByLabel("Weight in kg, set B1").fill("62.5");
  await row.getByLabel("Reps, set B1").fill("8");
  await row.getByLabel("Reps, set B1").blur();
  await row.getByRole("button", { name: "Time next set" }).click();
  await expect(row.getByRole("status").getByText("Timing this set")).toBeVisible();
  for (const label of ["Top", "B1"]) {
    await row.getByRole("button", { name: `Complete set ${label}` }).click();
    await expect(row.getByRole("button", { name: `Mark set ${label} not done` })).toBeVisible();
  }
  await expect(row.getByLabel("2 of 2 sets done")).toBeVisible();

  // Finish: the other exercises are not done, so the app asks first.
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  const confirm = dialog(page, "Finish workout?");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();

  await expect(page.getByRole("tab", { name: "Session", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Week", exact: true }).click();
  await expect(page.getByRole("img", { name: /training days in the last 7 days/ })).toBeVisible();
  await page.getByRole("tab", { name: "Records", exact: true }).click();
  await expect(page.getByText("No new records", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Session", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save image" }).click();
  const card = await downloadPromise;
  expect(card.suggestedFilename()).toMatch(/^dusk-session-.*\.png$/);
  expect(await card.failure()).toBeNull();

  await page.goto("/training/history");
  const entry = page.getByRole("link", { name: /Pull A/ });
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page.getByRole("heading", { name: "Pull A", level: 1 })).toBeVisible();
  await expect(page.getByText("Barbell Row").first()).toBeVisible();
  await expect(page.getByText(/since last set log/).first()).toBeVisible();
  await expect(page.getByText(/s\/rep avg/).first()).toBeVisible();

  await page.getByRole("button", { name: "Add prep set" }).first().click();
  const prep = dialog(page, "Add prep set");
  await prep.getByLabel("Weight (kg)").fill("40");
  await prep.getByLabel("Reps", { exact: true }).fill("5");
  await prep.getByRole("button", { name: "Save set" }).click();
  await expect(prep).toBeHidden();
  await expect(page.getByText("Prep", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add main set" }).first().click();
  const main = dialog(page, "Add main set");
  await main.getByLabel("Weight (kg)").fill("60");
  await main.getByLabel("Reps", { exact: true }).fill("10");
  await main.getByLabel("Set time in seconds (optional)").fill("20");
  await main.getByRole("button", { name: "Save set" }).click();
  await expect(main).toBeHidden();
  await expect(page.getByText("2 s/rep avg", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Rename workout" }).click();
  const rename = dialog(page, "Rename workout");
  await rename.getByRole("textbox", { name: "Workout name" }).fill("Back and biceps");
  await rename.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: "Back and biceps", level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Back and biceps", level: 1 })).toBeVisible();
});

test("Training shows weekly cardio totals and updates after logging", async ({ page }) => {
  await openApp(page, "/training");
  const summary = page.getByRole("region", { name: "Cardio summary" });
  await expect(summary.getByText("0 sessions", { exact: true })).toBeVisible();
  await summary.getByRole("button", { name: "Log cardio" }).click();
  const log = dialog(page, "Log cardio");
  await log.getByRole("button", { name: "Walk", exact: true }).click();
  await log.getByLabel("Duration (min)").fill("30");
  await log.getByLabel("Distance (km)").fill("2.5");
  await log.getByRole("button", { name: "Save", exact: true }).click();
  await expect(log).toBeHidden();
  await expect(summary.getByText("1 session · 2.5 km recorded")).toBeVisible();
  await expect(summary.getByText("30", { exact: true })).toBeVisible();
  await expect(summary.getByText("30 min", { exact: true })).toBeVisible();
});
