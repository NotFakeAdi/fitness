import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { parseBackupText } from "../src/lib/backup/schema";
import { blockExternal, createAndLogFood, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await blockExternal(page);
});

async function download(page: Page, click: () => Promise<void>): Promise<{ file: Download; text: string }> {
  const [file] = await Promise.all([page.waitForEvent("download"), click()]);
  const path = await file.path();
  return { file, text: await readFile(path, "utf8") };
}

test("export a backup (and a CSV) that the app's own validator accepts", async ({ page }) => {
  const food = { name: "E2E Backup Rice", servingG: 100, kcal: 200, protein: 10, carbs: 20, fat: 5 };
  await openApp(page, "/food");
  await createAndLogFood(page, food, 150);
  await expect(page.getByTestId("total-calories")).toHaveText("300");

  await page.goto("/profile/data");
  await expect(page.getByTestId("app-booting")).toHaveCount(0);

  const json = await download(page, () => page.getByRole("button", { name: "Export backup" }).click());
  expect(json.file.suggestedFilename()).toMatch(/\.json$/);

  const parsed = parseBackupText(json.text);
  if (!parsed.ok) throw new Error(`Backup rejected: ${parsed.error}`);
  const { backup } = parsed;
  expect(backup.format).toBe("dusk-backup");
  expect(backup.version).toBe(1);
  expect(parsed.ignoredTables).toEqual([]);

  // The seed and the records logged above are in it. A fresh device has no programme (blank start).
  expect(backup.tables.exercises?.length ?? 0).toBeGreaterThan(0);
  expect(backup.tables.programs?.length ?? 0).toBe(0);
  const saved = backup.tables.foods?.find((f) => f.name === food.name);
  expect(saved, "custom food in backup").toBeTruthy();
  const entry = backup.tables.foodEntries?.find((e) => e.foodId === saved!.id);
  expect(entry, "food entry in backup").toBeTruthy();
  expect(entry).toMatchObject({ quantity: 150, unit: "g", deletedAt: null });

  // CSV: the food log export carries the entry with its computed nutrients.
  const csv = await download(page, () => page.getByRole("button", { name: "Food log" }).click());
  expect(csv.file.suggestedFilename()).toBe("dusk-food.csv");
  const lines = csv.text.trim().split(/\r?\n/);
  expect(lines[0]).toContain("kcal");
  const row = lines.find((l) => l.includes(food.name));
  expect(row, "food row in CSV").toBeTruthy();
  expect(row).toContain(",150,g,300,15,30,7.5,");
});
