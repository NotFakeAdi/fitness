import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "../db";
import type { Food, FoodEntry, FoodSnapshot, FoodUnit, Nutrients } from "../types";
import { fmtNum } from "../units";
import { entryNutrients, nutrientsFor, sumNutrients } from "./totals";
import { allowedUnits, convertQuantity, oneServingIn, quantityFactor } from "./units";
import { findRecentSame, fmtMacro, foodFieldsFromDraft, emptyDraft, searchFoods, snapshotOf, validateDraft } from "./foods";
import { createFood, deleteFood, logFood, logMeal, quickAdd, createMeal, updateFood, updateEntry, deleteEntry, restoreEntry, updateMeal, deleteMeal, restoreMeal, validateMeal, scaleMealItems } from "./actions";
import { commonFoodById, refToFood } from "./common-foods";
import { ensureSavedFood, isRefId } from "./reference";
import { groupEntries, weekSummary } from "./diary";

const n = (p: Partial<Nutrients>): Nutrients => ({ calories: null, protein: null, carbs: null, fat: null, fiber: null, micros: {}, ...p });

const EGG: FoodSnapshot = { name: "Egg", brand: null, servingQty: 1, servingUnit: "piece", servingGrams: 50, nutrients: n({ calories: 75, protein: 6.5 }), source: "manual" };
const OATS: FoodSnapshot = { name: "Oats", brand: "Acme", servingQty: 100, servingUnit: "g", servingGrams: null, nutrients: n({ calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6 }), source: "label" };
const WHEY: FoodSnapshot = { name: "Whey", brand: null, servingQty: 1, servingUnit: "scoop", servingGrams: 30, nutrients: n({ calories: 120, protein: 24 }), source: "label" };
const MILK: FoodSnapshot = { name: "Milk", brand: null, servingQty: 250, servingUnit: "ml", servingGrams: null, nutrients: n({ calories: 160, protein: 8 }), source: "label" };

let seq = 0;
function entry(snapshot: FoodSnapshot, quantity: number, unit: FoodUnit, extra: Partial<FoodEntry> = {}): FoodEntry {
  const t = new Date().toISOString();
  seq++;
  return {
    id: `e${seq}`, createdAt: t, updatedAt: t, deletedAt: null, rev: 1,
    dateKey: "2026-12-10", loggedAt: t, foodId: "f1", mealId: null, group: null,
    quantity, unit, snapshot, clientOpId: `op${seq}`, ...extra,
  };
}

describe("quantity maths", () => {
  it("egg example: 3 pieces = 225 kcal, 19.5 g protein", () => {
    const r = entryNutrients(entry(EGG, 3, "piece"));
    expect(r.calories).toBe(225);
    expect(r.protein).toBe(19.5);
    expect(r.carbs).toBeNull();
  });

  it("per-100 g food logged in grams", () => {
    const r = nutrientsFor(OATS, 150, "g")!;
    expect(r.calories).toBeCloseTo(583.5, 10);
    expect(r.fiber).toBeCloseTo(15.9, 10);
    // and in ounces (exact g<->oz)
    const oz = nutrientsFor(OATS, 1, "oz")!;
    expect(oz.calories).toBeCloseTo(389 * 0.28349523125, 10);
  });

  it("decimal quantities: 1.5 scoops, 0.75 servings", () => {
    expect(nutrientsFor(WHEY, 1.5, "scoop")!.protein).toBe(36);
    expect(nutrientsFor(OATS, 0.75, "serving")!.calories).toBeCloseTo(291.75, 10);
  });

  it("servings vs own unit vs grams when servingGrams is known", () => {
    expect(quantityFactor(EGG, 2, "serving")).toBe(2);
    expect(quantityFactor(EGG, 2, "piece")).toBe(2);
    expect(quantityFactor(EGG, 100, "g")).toBe(2);
    expect(quantityFactor(OATS, 1, "serving")).toBe(1);
    expect(quantityFactor(OATS, 50, "g")).toBe(0.5);
    expect(oneServingIn(OATS, "g")).toBe(100);
    expect(convertQuantity(WHEY, 60, "g", "scoop")).toBe(2);
  });

  it("never converts incompatible units", () => {
    expect(quantityFactor(MILK, 100, "g")).toBeNull(); // no density stated
    expect(quantityFactor(MILK, 1, "cup")).toBeNull();
    expect(quantityFactor(EGG, 1, "slice")).toBeNull();
    expect(quantityFactor({ ...EGG, servingGrams: null }, 50, "g")).toBeNull();
    expect(allowedUnits(MILK)).toEqual(["ml", "serving"]);
    expect(allowedUnits(EGG)).toEqual(["piece", "serving", "g", "oz"]);
    expect(nutrientsFor(MILK, 100, "g")).toBeNull();
  });
});

describe("totals", () => {
  it("keeps full precision internally and rounds only for display", () => {
    const tiny: FoodSnapshot = { ...EGG, nutrients: n({ calories: 0.1, protein: 0.1, fat: 0.2 }) };
    const list = Array.from({ length: 30 }, () => entry(tiny, 1, "piece"));
    const { totals } = sumNutrients(list);
    // floating-point accumulation is not rounded away internally...
    expect(totals.calories).not.toBe(3);
    expect(totals.calories).toBeCloseTo(3, 10);
    // ...display rounds it cleanly
    expect(fmtMacro("calories", totals.calories)).toBe("3");
    expect(fmtMacro("protein", totals.protein)).toBe("3");
    expect(fmtMacro("fat", totals.fat)).toBe("6");
    expect(fmtNum(0.1 + 0.2, 1)).toBe("0.3");
  });

  it("null propagation and unknown counts", () => {
    const list = [
      entry(EGG, 3, "piece"), // fibre unknown
      entry(OATS, 50, "g"), // all known
      entry({ ...OATS, nutrients: n({ calories: 100 }) }, 1, "serving"), // only kcal
    ];
    const s = sumNutrients(list);
    expect(s.count).toBe(3);
    expect(s.totals.calories).toBeCloseTo(225 + 194.5 + 100, 10);
    expect(s.totals.fiber).toBeCloseTo(5.3, 10);
    expect(s.unknown).toEqual({ calories: 0, protein: 1, carbs: 2, fat: 2, fiber: 2 });
    // field with no known value anywhere stays null, never 0
    const only = sumNutrients([entry(EGG, 1, "piece")]);
    expect(only.totals.fiber).toBeNull();
    expect(only.unknown.fiber).toBe(1);
    expect(sumNutrients([]).totals.calories).toBeNull();
  });

  it("ignores soft-deleted entries and sums micros", () => {
    const a = entry({ ...EGG, nutrients: n({ calories: 75, micros: { sodium_mg: 70 } }) }, 2, "piece");
    const b = entry(EGG, 1, "piece", { deletedAt: new Date().toISOString() });
    const s = sumNutrients([a, b]);
    expect(s.count).toBe(1);
    expect(s.totals.calories).toBe(150);
    expect(s.totals.micros.sodium_mg).toBe(140);
  });

  it("week summary counts logged days", () => {
    const list = [entry(EGG, 1, "piece", { dateKey: "2026-12-10" }), entry(EGG, 2, "piece", { dateKey: "2026-12-08" }), entry(EGG, 2, "piece", { dateKey: "2026-12-01" })];
    const w = weekSummary(list, "2026-12-10");
    expect(w.days).toHaveLength(7);
    expect(w.days[0].dateKey).toBe("2026-12-04");
    expect(w.daysLogged).toBe(2);
    expect(w.total.totals.calories).toBe(225);
  });

  it("groups by label with unlabelled last", () => {
    const g = groupEntries([entry(EGG, 1, "piece"), entry(EGG, 1, "piece", { group: "Pre-workout" })]);
    expect(g.map((x) => x.label)).toEqual(["Pre-workout", null]);
  });
});

describe("helpers", () => {
  it("search matches name and brand", () => {
    const foods = [
      { name: "Rolled oats", brand: "Acme", favorite: false, lastUsedAt: null },
      { name: "Egg", brand: null, favorite: true, lastUsedAt: "2026-12-01T00:00:00Z" },
      { name: "Oat milk", brand: "Oatly", favorite: false, lastUsedAt: null },
    ];
    expect(searchFoods(foods, "acme").map((f) => f.name)).toEqual(["Rolled oats"]);
    expect(searchFoods(foods, "oat").map((f) => f.name)).toEqual(["Oat milk", "Rolled oats"]);
    expect(searchFoods(foods, "oatly milk").map((f) => f.name)).toEqual(["Oat milk"]);
  });

  it("recent duplicate warning within 2 minutes", () => {
    const now = Date.now();
    const recent = { foodId: "f1", mealId: null, quantity: 3, unit: "piece" as FoodUnit, createdAt: new Date(now - 30_000).toISOString(), deletedAt: null };
    const old = { ...recent, createdAt: new Date(now - 5 * 60_000).toISOString() };
    expect(findRecentSame([recent], { foodId: "f1", quantity: 3, unit: "piece" }, now)).toBe(recent);
    expect(findRecentSame([recent], { foodId: "f1", quantity: 2, unit: "piece" }, now)).toBeNull();
    expect(findRecentSame([old], { foodId: "f1", quantity: 3, unit: "piece" }, now)).toBeNull();
  });

  it("draft validation: blanks stay null, not 0", () => {
    const d = { ...emptyDraft(), name: "Egg", servingQty: 1, servingUnit: "piece" as FoodUnit, calories: 75, protein: 6.5 };
    expect(validateDraft(d)).toEqual({});
    const f = foodFieldsFromDraft({ ...d, micros: [{ name: "Sodium", unit: "mg", value: 70 }] });
    expect(f.nutrients).toEqual({ calories: 75, protein: 6.5, carbs: null, fat: null, fiber: null, micros: { sodium_mg: 70 } });
    expect(validateDraft({ ...d, name: " ", servingQty: 0 })).toMatchObject({ name: expect.any(String), servingQty: expect.any(String) });
  });
});

describe("repo-backed logging", () => {
  beforeEach(() => {
    __setDb(new FitnessDB(`food-test-${Math.random()}`));
  });
  afterEach(async () => {
    const db = getDb();
    db.close();
    await db.delete();
    __setDb(null);
  });

  async function makeEgg(): Promise<Food> {
    return createFood({ name: "Egg", brand: null, servingQty: 1, servingUnit: "piece", servingGrams: 50, nutrients: n({ calories: 75, protein: 6.5 }), source: "manual", sourceNote: null, favorite: false });
  }

  it("logs the egg example and stamps lastUsedAt", async () => {
    const egg = await makeEgg();
    const r = await logFood({ food: egg, quantity: 3, unit: "piece", dateKey: "2026-12-10", clientOpId: "op-1" });
    expect(r.status).toBe("ok");
    const rows = await getDb().foodEntries.toArray();
    expect(rows).toHaveLength(1);
    expect(entryNutrients(rows[0]).calories).toBe(225);
    expect(entryNutrients(rows[0]).protein).toBe(19.5);
    expect((await getDb().foods.get(egg.id))!.lastUsedAt).not.toBeNull();
    expect(await getDb().outbox.count()).toBeGreaterThan(0);
  });

  it("snapshot is immutable after the food is edited or deleted", async () => {
    const egg = await makeEgg();
    await logFood({ food: egg, quantity: 3, unit: "piece", dateKey: "2026-12-10", clientOpId: "op-1" });
    const edited = await updateFood(egg.id, { name: "Big egg", nutrients: n({ calories: 90, protein: 8 }) });
    await deleteFood(egg.id);
    const [row] = await getDb().foodEntries.toArray();
    expect(row.snapshot.name).toBe("Egg");
    expect(row.snapshot.nutrients.calories).toBe(75);
    expect(entryNutrients(row).calories).toBe(225);
    expect(edited!.nutrients.calories).toBe(90);
    // the in-memory food object mutated afterwards must not leak into the stored snapshot
    egg.nutrients.calories = 1000;
    const again = await getDb().foodEntries.get(row.id);
    expect(again!.snapshot.nutrients.calories).toBe(75);
  });

  it("rejects a repeated clientOpId (double tap) without a second entry", async () => {
    const egg = await makeEgg();
    const [a, b] = await Promise.all([
      logFood({ food: egg, quantity: 1, unit: "piece", dateKey: "2026-12-10", clientOpId: "same" }),
      logFood({ food: egg, quantity: 1, unit: "piece", dateKey: "2026-12-10", clientOpId: "same" }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual(["duplicate", "ok"]);
    const c = await logFood({ food: egg, quantity: 1, unit: "piece", dateKey: "2026-12-10", clientOpId: "same" });
    expect(c.status).toBe("duplicate");
    expect(await getDb().foodEntries.count()).toBe(1);
    // the unique index itself rejects a raw duplicate too
    const row = (await getDb().foodEntries.toArray())[0];
    await expect(getDb().foodEntries.add({ ...row, id: "other" })).rejects.toMatchObject({ name: "ConstraintError" });
  });

  it("quick add stores a manual snapshot with foodId null", async () => {
    const r = await quickAdd({ name: "", nutrients: { calories: 250, protein: null, carbs: null, fat: null, fiber: null }, dateKey: "2026-12-10", clientOpId: "qa" });
    expect(r.status).toBe("ok");
    const [row] = await getDb().foodEntries.toArray();
    expect(row.foodId).toBeNull();
    expect(row.snapshot.source).toBe("manual");
    expect(row.snapshot.nutrients.protein).toBeNull();
    expect((await quickAdd({ nutrients: { calories: 250, protein: null, carbs: null, fat: null, fiber: null }, dateKey: "2026-12-10", clientOpId: "qa" })).status).toBe("duplicate");
  });

  it("saved meal logging creates one entry per item with mealId and its own snapshot", async () => {
    const egg = await makeEgg();
    const oats = await createFood({ ...OATS, sourceNote: null, favorite: false });
    const meal = await createMeal({ name: "Breakfast bowl", favorite: false, items: [{ foodId: egg.id, quantity: 2, unit: "piece" }, { foodId: oats.id, quantity: 60, unit: "g" }] });
    const foods = new Map([[egg.id, egg], [oats.id, oats]]);
    const r = await logMeal({ meal, foods, dateKey: "2026-12-10", clientOpId: "meal-op" });
    expect(r.status).toBe("ok");
    const rows = await getDb().foodEntries.toArray();
    expect(rows).toHaveLength(2);
    expect(rows.every((e) => e.mealId === meal.id)).toBe(true);
    expect(new Set(rows.map((e) => e.clientOpId)).size).toBe(2);
    expect(rows.find((e) => e.foodId === oats.id)!.snapshot.name).toBe("Oats");
    const s = sumNutrients(rows);
    expect(s.totals.calories).toBeCloseTo(150 + 389 * 0.6, 10);
    // repeating the same action is rejected as a whole
    expect((await logMeal({ meal, foods, dateKey: "2026-12-10", clientOpId: "meal-op" })).status).toBe("duplicate");
    expect(await getDb().foodEntries.count()).toBe(2);
    expect((await getDb().meals.get(meal.id))!.lastUsedAt).not.toBeNull();
  });

  it("logs a preset scaled by a portion factor into a chosen label", async () => {
    const egg = await makeEgg();
    const oats = await createFood({ ...OATS, sourceNote: null, favorite: false });
    const meal = await createMeal({ name: "Breakfast bowl", favorite: false, items: [{ foodId: egg.id, quantity: 2, unit: "piece" }, { foodId: oats.id, quantity: 60, unit: "g" }] });
    const foods = new Map([[egg.id, egg], [oats.id, oats]]);
    const r = await logMeal({ meal, foods, dateKey: "2026-12-10", group: "Lunch", clientOpId: "half", scale: 0.5 });
    expect(r.status).toBe("ok");
    const rows = await getDb().foodEntries.toArray();
    expect(rows.map((e) => e.quantity).sort((a, b) => a - b)).toEqual([1, 30]);
    expect(rows.every((e) => e.group === "Lunch")).toBe(true);
    expect(sumNutrients(rows).totals.calories).toBeCloseTo(75 + 389 * 0.3, 10);
    // the preset itself is unchanged
    expect((await getDb().meals.get(meal.id))!.items[1].quantity).toBe(60);
    expect(scaleMealItems([{ quantity: 1 }], 1.5)).toEqual([{ quantity: 1.5 }]);
    expect(scaleMealItems([{ quantity: 1 }], 1 / 3)).toEqual([{ quantity: 0.33 }]);
    expect((await logMeal({ meal, foods, dateKey: "2026-12-10", clientOpId: "zero", scale: 0 })).status).toBe("invalid");
  });

  it("a preset built from common foods references the user's saved copies; edit, rename, delete", async () => {
    const roti = (await ensureSavedFood(refToFood(commonFoodById("ref-roti")!))).food;
    const dal = (await ensureSavedFood(refToFood(commonFoodById("ref-moong-dal-cooked")!))).food;
    expect(isRefId(roti.id) || isRefId(dal.id)).toBe(false);
    const foods = new Map([[roti.id, roti], [dal.id, dal]]);
    const fields = { name: "Dal roti", favorite: false, items: [{ foodId: roti.id, quantity: 2, unit: "piece" as FoodUnit }, { foodId: dal.id, quantity: 1, unit: "serving" as FoodUnit }] };
    expect(validateMeal(fields, foods)).toBeNull();
    // an unsaved reference id is not a real food
    expect(validateMeal({ ...fields, items: [{ foodId: "ref-roti", quantity: 1, unit: "piece" }] }, foods)).toMatch(/no longer exists/);
    const meal = await createMeal(fields);
    await updateMeal(meal.id, { name: "  Dal roti (light) ", items: [fields.items[0]] });
    const got = (await getDb().meals.get(meal.id))!;
    expect(got.name).toBe("Dal roti (light)");
    expect(got.items).toHaveLength(1);
    await deleteMeal(meal.id);
    expect((await getDb().meals.get(meal.id))!.deletedAt).not.toBeNull();
    await restoreMeal(meal.id);
    expect((await getDb().meals.get(meal.id))!.deletedAt).toBeNull();
  });

  it("edits quantity on an existing entry and soft-deletes with undo", async () => {
    const egg = await makeEgg();
    const r = await logFood({ food: egg, quantity: 3, unit: "piece", dateKey: "2026-12-10", clientOpId: "op-x" });
    const e = (r as { entries: FoodEntry[] }).entries[0];
    const up = await updateEntry(e, { quantity: 1.5, unit: "piece" });
    expect(entryNutrients(up!).calories).toBe(112.5);
    await expect(updateEntry(e, { unit: "ml" })).rejects.toThrow();
    await deleteEntry(e.id);
    expect(sumNutrients(await getDb().foodEntries.toArray()).count).toBe(0);
    await restoreEntry(e.id);
    expect(sumNutrients(await getDb().foodEntries.toArray()).count).toBe(1);
  });

  it("refuses an incompatible unit when logging", async () => {
    const egg = await makeEgg();
    const r = await logFood({ food: egg, quantity: 1, unit: "ml", dateKey: "2026-12-10", clientOpId: "bad" });
    expect(r.status).toBe("invalid");
    expect(await getDb().foodEntries.count()).toBe(0);
  });
});

it("snapshotOf deep-copies micros", () => {
  const f = { ...EGG, nutrients: n({ micros: { sodium_mg: 1 } }) };
  const s = snapshotOf(f);
  f.nutrients.micros.sodium_mg = 2;
  expect(s.nutrients.micros.sodium_mg).toBe(1);
});
