import type { FoodEntry, FoodSnapshot, FoodUnit, Nutrients } from "../types";
import { quantityFactor } from "./units";

/**
 * Nutrient maths. Pure functions, full precision. Round only for display.
 * Unknown values stay null; they are never treated as 0.
 */

export type MacroKey = "calories" | "protein" | "carbs" | "fat" | "fiber";
export const MACRO_KEYS: MacroKey[] = ["calories", "protein", "carbs", "fat", "fiber"];

export const emptyNutrients = (): Nutrients => ({
  calories: null, protein: null, carbs: null, fat: null, fiber: null, micros: {},
});

/** Scale a nutrient set by a factor. null stays null. */
export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  const s = (v: number | null) => (v === null || v === undefined ? null : v * factor);
  const micros: Record<string, number> = {};
  for (const [k, v] of Object.entries(n.micros ?? {})) {
    if (typeof v === "number" && Number.isFinite(v)) micros[k] = v * factor;
  }
  return {
    calories: s(n.calories), protein: s(n.protein), carbs: s(n.carbs), fat: s(n.fat), fiber: s(n.fiber), micros,
  };
}

/**
 * Nutrients for `quantity` of `unit` of a snapshot/food.
 * Returns null when the unit cannot be converted (incompatible units are never guessed).
 */
export function nutrientsFor(food: Pick<FoodSnapshot, "servingQty" | "servingUnit" | "servingGrams" | "nutrients">, quantity: number, unit: FoodUnit): Nutrients | null {
  const f = quantityFactor(food, quantity, unit);
  if (f === null) return null;
  return scaleNutrients(food.nutrients, f);
}

/**
 * Nutrients of one logged entry, computed from its frozen snapshot.
 * If the entry's unit cannot be converted (should never happen, the UI disallows it),
 * every value is unknown (null) rather than a guess.
 */
export function entryNutrients(e: FoodEntry): Nutrients {
  return nutrientsFor(e.snapshot, e.quantity, e.unit) ?? emptyNutrients();
}

export interface NutrientSum {
  totals: Nutrients;
  unknown: Record<MacroKey, number>;
  count: number;
}

/**
 * Sum a list of entries (soft-deleted entries are ignored).
 * totals: sum of known values, null if no entry has a known value for that field.
 * unknown: number of entries whose value for that field is null.
 * micros: summed over entries that report the micro; see `microsMissing` for how many don't.
 */
export function sumNutrients(entries: FoodEntry[]): NutrientSum {
  return sumNutrientList(entries.filter((e) => !e.deletedAt).map(entryNutrients));
}

/** Same rules as sumNutrients, for plain nutrient sets (e.g. a saved meal preview). */
export function sumNutrientList(list: Nutrients[]): NutrientSum {
  const totals = emptyNutrients();
  const unknown: Record<MacroKey, number> = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  let count = 0;
  for (const n of list) {
    count++;
    for (const k of MACRO_KEYS) {
      const v = n[k];
      if (v === null || v === undefined) unknown[k]++;
      else totals[k] = (totals[k] ?? 0) + v;
    }
    for (const [mk, mv] of Object.entries(n.micros)) {
      totals.micros[mk] = (totals.micros[mk] ?? 0) + mv;
    }
  }
  return { totals, unknown, count };
}

/** For each micro key present in any entry: how many entries do NOT report it. */
export function microsMissing(entries: FoodEntry[]): Record<string, number> {
  const live = entries.filter((e) => !e.deletedAt);
  const keys = new Set<string>();
  for (const e of live) for (const k of Object.keys(e.snapshot.nutrients.micros ?? {})) keys.add(k);
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = live.filter((e) => !(k in (e.snapshot.nutrients.micros ?? {}))).length;
  return out;
}
