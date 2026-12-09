import type { Food, FoodUnit } from "../types";

/**
 * Food quantity units. Conversions are only done when they are exact or stated:
 *  - same unit -> ratio
 *  - "serving" -> multiples of the food's default serving
 *  - g <-> oz (exact definition)
 *  - g / oz <-> the food's own unit only when servingGrams is stated
 * Anything else (ml <-> g without a density, cup <-> ml, piece <-> slice) is refused.
 */

export const G_PER_OZ = 28.349523125;

export const FOOD_UNITS: FoodUnit[] = ["piece", "g", "ml", "scoop", "slice", "serving", "cup", "tbsp", "tsp", "oz"];

const SINGULAR: Record<FoodUnit, string> = {
  piece: "piece", g: "g", ml: "ml", scoop: "scoop", slice: "slice", serving: "serving",
  cup: "cup", tbsp: "tbsp", tsp: "tsp", oz: "oz",
};
const PLURAL: Record<FoodUnit, string> = {
  piece: "pieces", g: "g", ml: "ml", scoop: "scoops", slice: "slices", serving: "servings",
  cup: "cups", tbsp: "tbsp", tsp: "tsp", oz: "oz",
};

/** "piece" / "pieces", "g". Quantity 1 is singular. */
export function unitLabel(unit: FoodUnit, qty?: number | null): string {
  return qty === 1 ? SINGULAR[unit] : PLURAL[unit];
}

export const isMassUnit = (u: FoodUnit) => u === "g" || u === "oz";

/** Grams in one of a mass unit. */
const gramsPer = (u: FoodUnit) => (u === "g" ? 1 : u === "oz" ? G_PER_OZ : null);

type ServingInfo = Pick<Food, "servingQty" | "servingUnit" | "servingGrams">;

/** Gram weight of one default serving, if known (stated or exact). */
export function gramsPerServing(food: ServingInfo): number | null {
  const gp = gramsPer(food.servingUnit);
  if (gp !== null) return food.servingQty * gp;
  if (food.servingGrams !== null && food.servingGrams !== undefined && food.servingGrams > 0) return food.servingGrams;
  return null;
}

/**
 * How many default servings `quantity` of `unit` is. null = incompatible, refuse.
 * Nutrients are stored per default serving, so this is the nutrient multiplier.
 */
export function quantityFactor(food: ServingInfo, quantity: number, unit: FoodUnit): number | null {
  if (!Number.isFinite(quantity) || quantity < 0) return null;
  if (!(food.servingQty > 0)) return null;
  if (unit === food.servingUnit) return quantity / food.servingQty;
  if (unit === "serving") return quantity;
  const gp = gramsPer(unit);
  if (gp !== null) {
    const perServing = gramsPerServing(food);
    if (perServing === null || perServing <= 0) return null;
    return (quantity * gp) / perServing;
  }
  return null;
}

/** Units this food can be logged in, own unit first. */
export function allowedUnits(food: ServingInfo): FoodUnit[] {
  const out: FoodUnit[] = [food.servingUnit];
  if (food.servingUnit !== "serving") out.push("serving");
  if (gramsPerServing(food) !== null) {
    for (const u of ["g", "oz"] as FoodUnit[]) if (!out.includes(u)) out.push(u);
  }
  return out;
}

/** Quantity of `unit` that equals one default serving (for the quick multipliers). */
export function oneServingIn(food: ServingInfo, unit: FoodUnit): number | null {
  const f = quantityFactor(food, 1, unit);
  if (f === null || f === 0) return null;
  return 1 / f;
}

/** Convert a quantity between two units of the same food. null when not allowed. */
export function convertQuantity(food: ServingInfo, quantity: number, from: FoodUnit, to: FoodUnit): number | null {
  const f = quantityFactor(food, quantity, from);
  const one = oneServingIn(food, to);
  if (f === null || one === null) return null;
  return f * one;
}

/** Sensible +/- step for a unit. */
export function stepFor(unit: FoodUnit): number {
  switch (unit) {
    case "g": case "ml": return 10;
    case "oz": return 0.5;
    case "serving": case "cup": return 0.25;
    case "scoop": case "tbsp": case "tsp": return 0.5;
    default: return 1;
  }
}

/** Strip float noise from a typed/stepped quantity (e.g. 0.30000000000000004 -> 0.3). Not used on nutrients. */
export const cleanQty = (q: number) => Math.round(q * 1e9) / 1e9;

/** Human description of the default serving: "1 piece", "100 g", "1 scoop (30 g)". */
export function servingText(food: ServingInfo): string {
  const base = `${fmtQty(food.servingQty)} ${unitLabel(food.servingUnit, food.servingQty)}`;
  if (!isMassUnit(food.servingUnit) && food.servingGrams) return `${base} (${fmtQty(food.servingGrams)} g)`;
  return base;
}

/** Quantity for display: up to 2 decimals, no trailing zeros. */
export function fmtQty(q: number): string {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(q);
}
