import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "../db";
import { archiveFood, createFood, deleteFood, logFood } from "./actions";
import { COMMON_FOODS, commonFoodById, refNutrients, refToFood, refToFoodFields, searchCommonFoods } from "./common-foods";
import { ensureSavedFood, findFoodByRef, isRefId, refIdOf } from "./reference";
import { entryNutrients, nutrientsFor } from "./totals";
import { allowedUnits, FOOD_UNITS } from "./units";

describe("common foods library", () => {
  it("has ~200 items with unique, stable ids", () => {
    expect(COMMON_FOODS.length).toBeGreaterThanOrEqual(180);
    const ids = COMMON_FOODS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^ref-[a-z0-9-]+$/);
    expect(new Set(COMMON_FOODS.map((r) => r.name.toLowerCase())).size).toBe(ids.length);
  });

  it("values are finite, non-negative, never NaN; unknown is null", () => {
    for (const r of COMMON_FOODS) {
      expect(Number.isFinite(r.kcal), r.id).toBe(true);
      for (const v of [r.kcal, r.protein, r.carbs, r.fat, r.fiber]) {
        if (v === null) continue;
        expect(Number.isFinite(v) && v >= 0, r.id).toBe(true);
      }
      // per 100 g: macros can't weigh more than 100 g
      expect((r.protein ?? 0) + (r.carbs ?? 0) + (r.fat ?? 0), r.id).toBeLessThanOrEqual(100.5);
    }
  });

  it("kcal roughly matches 4P + 4C + 9F for most items", () => {
    const checked = COMMON_FOODS.filter((r) => !r.alcohol && r.protein !== null && r.carbs !== null && r.fat !== null && r.kcal >= 20);
    const off = checked.filter((r) => {
      const est = 4 * r.protein! + 4 * r.carbs! + 9 * r.fat!;
      return Math.abs(est - r.kcal) > Math.max(10, r.kcal * 0.12);
    });
    // Reference carbs include fibre for some items (e.g. sweet corn, ketchup), so a few differ.
    expect(off.length, off.map((r) => r.id).join(", ")).toBeLessThanOrEqual(Math.ceil(checked.length * 0.03));
  });

  it("servings are valid, positive and convertible", () => {
    for (const r of COMMON_FOODS) {
      expect(r.servings.length, r.id).toBeGreaterThanOrEqual(1);
      expect(r.servings.length, r.id).toBeLessThanOrEqual(3);
      for (const [unit, qty, amount] of r.servings) {
        expect(FOOD_UNITS, r.id).toContain(unit);
        expect(qty > 0 && amount > 0, r.id).toBe(true);
        if (unit === "g") expect(amount, r.id).toBe(qty);
        // drinks are per ml and never pretend to know their weight
        if (r.base === "ml") expect(unit, r.id).toBe("ml");
      }
    }
  });

  it("aliases are lowercase and trimmed", () => {
    for (const r of COMMON_FOODS) for (const a of r.aliases) expect(a, r.id).toBe(a.trim().toLowerCase());
  });

  it("maps into the Food shape at the default serving", () => {
    const roti = commonFoodById("ref-roti")!;
    const f = refToFoodFields(roti);
    expect(f).toMatchObject({ servingQty: 1, servingUnit: "piece", servingGrams: 40, source: "imported", sourceNote: "Common foods · ref-roti" });
    expect(f.nutrients.calories).toBeCloseTo(264 * 0.4, 1);
    expect(allowedUnits(f)).toEqual(["piece", "serving", "g", "oz"]);
    // 80 g of roti = two rotis
    expect(nutrientsFor(f, 80, "g")!.calories).toBeCloseTo(f.nutrients.calories! * 2, 5);

    const milk = refToFoodFields(commonFoodById("ref-milk-toned")!);
    expect(milk).toMatchObject({ servingQty: 250, servingUnit: "ml", servingGrams: null });
    expect(milk.nutrients.calories).toBe(145);

    const whey = commonFoodById("ref-whey")!;
    expect(whey.fiber).toBeNull();
    expect(refNutrients(whey, 30).fiber).toBeNull(); // unknown stays unknown, never 0
  });
});

describe("searchCommonFoods", () => {
  const names = (q: string) => searchCommonFoods(q).map((r) => r.id);

  it("finds by name and alias", () => {
    expect(names("paneer")[0]).toBe("ref-paneer");
    expect(names("dahi")).toContain("ref-curd");
    expect(names("yogurt")).toEqual(expect.arrayContaining(["ref-curd", "ref-greek-yogurt"]));
    expect(names("chapati")[0]).toBe("ref-roti");
    expect(names("coke")).toContain("ref-cola");
  });

  it("ranks name prefix first, then exact alias", () => {
    expect(names("egg")[0]).toMatch(/^ref-egg-/);
    expect(names("rice cooked")[0]).toBe("ref-rice-white-cooked");
    expect(names("curd")[0]).toBe("ref-curd");
  });

  it("needs every word and respects the limit", () => {
    expect(names("chicken breast cooked")).toEqual(["ref-chicken-breast-cooked"]);
    expect(searchCommonFoods("milk", 3)).toHaveLength(3);
    expect(names("")).toEqual([]);
    expect(names("zzzz")).toEqual([]);
  });
});

describe("copy on log", () => {
  beforeEach(() => {
    __setDb(new FitnessDB(`common-test-${Math.random()}`));
  });
  afterEach(async () => {
    const db = getDb();
    db.close();
    await db.delete();
  });

  it("saves a reference food once, logs against the saved copy, then reuses it", async () => {
    const ref = refToFood(commonFoodById("ref-paneer")!);
    expect(isRefId(ref.id)).toBe(true);

    const a = await ensureSavedFood(ref);
    expect(a.created).toBe(true);
    expect(isRefId(a.food.id)).toBe(false);
    expect(refIdOf(a.food)).toBe("ref-paneer");
    expect(a.food.nutrients).toEqual(ref.nutrients);

    const r = await logFood({ food: a.food, quantity: 50, unit: "g", dateKey: "2026-12-10", clientOpId: "op-1" });
    expect(r.status).toBe("ok");
    if (r.status === "ok") {
      expect(r.entries[0].foodId).toBe(a.food.id);
      expect(entryNutrients(r.entries[0]).calories).toBeCloseTo(132.5, 1);
    }

    const b = await ensureSavedFood(ref);
    expect(b).toMatchObject({ created: false, food: { id: a.food.id } });
    expect(await getDb().foods.count()).toBe(1);
  });

  it("reuses one saved copy when the same common food is saved concurrently", async () => {
    const ref = refToFood(commonFoodById("ref-paneer")!);
    const results = await Promise.all([ensureSavedFood(ref), ensureSavedFood(ref)]);

    expect(results.filter(result => result.created)).toHaveLength(1);
    expect(results[0].food.id).toBe(results[1].food.id);
    expect(await getDb().foods.count()).toBe(1);
  });

  it("an edited copy counts as the user's version", async () => {
    const ref = refToFood(commonFoodById("ref-roti")!);
    const mine = await createFood({ ...refToFoodFields(commonFoodById("ref-roti")!), nutrients: { ...ref.nutrients, calories: 120 } });
    const got = await ensureSavedFood(ref);
    expect(got).toMatchObject({ created: false, food: { id: mine.id } });
    expect(got.food.nutrients.calories).toBe(120);
  });

  it("brings back an archived copy and ignores deleted ones", async () => {
    const fields = refToFoodFields(commonFoodById("ref-banana")!);
    const old = await createFood(fields);
    await deleteFood(old.id);
    const arch = await createFood(fields);
    await archiveFood(arch.id, true);
    expect(findFoodByRef(await getDb().foods.toArray(), "ref-banana")?.id).toBe(arch.id);

    const got = await ensureSavedFood(refToFood(commonFoodById("ref-banana")!));
    expect(got.food.id).toBe(arch.id);
    expect(got.food.archived).toBe(false);
  });

  it("leaves real foods alone", async () => {
    const real = await createFood(refToFoodFields(commonFoodById("ref-apple")!));
    expect(await ensureSavedFood(real)).toEqual({ food: real, created: false });
  });
});
