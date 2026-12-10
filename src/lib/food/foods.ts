import type { Food, FoodEntry, FoodSnapshot, FoodUnit, NutrientSource, Nutrients } from "../types";
import { fmtNum } from "../units";
import { gramsPerServing, isMassUnit } from "./units";
import type { MacroKey } from "./totals";

/** Frozen copy of a food for a log entry. Deep-copies nutrients so later edits never leak in. */
export function snapshotOf(food: Pick<Food, "name" | "brand" | "servingQty" | "servingUnit" | "servingGrams" | "nutrients" | "source">): FoodSnapshot {
  return {
    name: food.name,
    brand: food.brand ?? null,
    servingQty: food.servingQty,
    servingUnit: food.servingUnit,
    servingGrams: food.servingGrams ?? null,
    nutrients: {
      calories: food.nutrients.calories ?? null,
      protein: food.nutrients.protein ?? null,
      carbs: food.nutrients.carbs ?? null,
      fat: food.nutrients.fat ?? null,
      fiber: food.nutrients.fiber ?? null,
      micros: { ...(food.nutrients.micros ?? {}) },
    },
    source: food.source,
  };
}

// ------------------------------------------------------------------ search

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Search by name + brand. Every word of the query must appear somewhere.
 * Ranking: name starts with query > word-start match > favourites > most recently used.
 */
export function searchFoods<F extends Pick<Food, "name" | "brand" | "favorite" | "lastUsedAt">>(foods: F[], query: string): F[] {
  const q = norm(query);
  if (!q) return [...foods].sort(byRecency);
  const words = q.split(/\s+/).filter(Boolean);
  const scored: { f: F; s: number }[] = [];
  for (const f of foods) {
    const name = norm(f.name);
    const hay = `${name} ${norm(f.brand ?? "")}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let s = 0;
    if (name.startsWith(q)) s += 100;
    else if (name.split(/\s+/).some((w) => w.startsWith(words[0]))) s += 50;
    if (f.favorite) s += 20;
    scored.push({ f, s });
  }
  return scored.sort((a, b) => b.s - a.s || byRecency(a.f, b.f)).map((x) => x.f);
}

function byRecency(a: Pick<Food, "lastUsedAt" | "name">, b: Pick<Food, "lastUsedAt" | "name">) {
  const la = a.lastUsedAt ?? "", lb = b.lastUsedAt ?? "";
  if (la !== lb) return la < lb ? 1 : -1;
  return a.name.localeCompare(b.name);
}

/** Foods used before, most recent first. */
export function recentFoods<F extends Pick<Food, "lastUsedAt" | "name">>(foods: F[], limit = 12): F[] {
  return foods.filter((f) => f.lastUsedAt).sort(byRecency).slice(0, limit);
}

// ------------------------------------------------------------------ recent duplicate warning

export const RECENT_DUPLICATE_MS = 2 * 60 * 1000;

/**
 * The most recent entry with the same food (or meal) and quantity created within `windowMs`.
 * Used to warn "Logged again?" — never to block.
 */
export function findRecentSame(
  entries: Pick<FoodEntry, "foodId" | "mealId" | "quantity" | "unit" | "createdAt" | "deletedAt">[],
  target: { foodId?: string | null; mealId?: string | null; quantity?: number; unit?: FoodUnit },
  now: number = Date.now(),
  windowMs = RECENT_DUPLICATE_MS,
) {
  let best: (typeof entries)[number] | null = null;
  for (const e of entries) {
    if (e.deletedAt) continue;
    const age = now - Date.parse(e.createdAt);
    if (age < 0 || age > windowMs) continue;
    if (target.mealId) {
      if (e.mealId !== target.mealId) continue;
    } else {
      if (!target.foodId || e.foodId !== target.foodId || e.mealId) continue;
      if (e.quantity !== target.quantity || e.unit !== target.unit) continue;
    }
    if (!best || e.createdAt > best.createdAt) best = e;
  }
  return best;
}

// ------------------------------------------------------------------ micronutrients

/** Units allowed in a micro key suffix, e.g. sodium_mg. */
export const MICRO_UNITS = ["mg", "g", "mcg", "iu", "pct"] as const;
export type MicroUnit = (typeof MICRO_UNITS)[number];

export function microKey(name: string, unit: MicroUnit): string {
  const slug = norm(name).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `${slug}_${unit}`;
}

export function parseMicroKey(key: string): { name: string; unit: string; label: string } {
  const m = /^(.*)_([a-z]+)$/.exec(key);
  const rawName = m && (MICRO_UNITS as readonly string[]).includes(m[2]) ? m[1] : key;
  const unitRaw = m && (MICRO_UNITS as readonly string[]).includes(m[2]) ? m[2] : "";
  const unit = unitRaw === "iu" ? "IU" : unitRaw === "pct" ? "%" : unitRaw === "mcg" ? "µg" : unitRaw;
  const name = rawName.replace(/_/g, " ");
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  return { name: rawName, unit, label };
}

export function fmtMicro(key: string, value: number): string {
  const { unit } = parseMicroKey(key);
  return `${fmtNum(value, value < 10 ? 2 : 1)}${unit ? (unit === "%" ? "%" : ` ${unit}`) : ""}`;
}

// ------------------------------------------------------------------ display

export const MACRO_LABEL: Record<MacroKey, string> = {
  calories: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat", fiber: "Fibre",
};
export const MACRO_UNIT: Record<MacroKey, string> = { calories: "kcal", protein: "g", carbs: "g", fat: "g", fiber: "g" };

/** Display rounding only: kcal to 0 dp, grams to 1 dp. */
export function fmtMacro(k: MacroKey, v: number | null | undefined): string {
  return fmtNum(v, k === "calories" ? 0 : 1);
}

export const SOURCE_LABEL: Record<NutrientSource, string> = { manual: "Manual", label: "Label", imported: "Imported" };

// ------------------------------------------------------------------ validation

export interface FoodDraft {
  name: string;
  brand: string;
  servingQty: number | null;
  servingUnit: FoodUnit;
  servingGrams: number | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  micros: { name: string; unit: MicroUnit; value: number | null }[];
  source: NutrientSource;
  sourceNote: string;
  favorite: boolean;
}

export function emptyDraft(): FoodDraft {
  return {
    name: "", brand: "", servingQty: 1, servingUnit: "serving", servingGrams: null,
    calories: null, protein: null, carbs: null, fat: null, fiber: null, micros: [],
    source: "manual", sourceNote: "", favorite: false,
  };
}

export function draftFromFood(f: Pick<Food, "name" | "brand" | "servingQty" | "servingUnit" | "servingGrams" | "nutrients" | "source" | "sourceNote" | "favorite">): FoodDraft {
  return {
    name: f.name, brand: f.brand ?? "", servingQty: f.servingQty, servingUnit: f.servingUnit, servingGrams: f.servingGrams,
    calories: f.nutrients.calories, protein: f.nutrients.protein, carbs: f.nutrients.carbs, fat: f.nutrients.fat, fiber: f.nutrients.fiber,
    micros: Object.entries(f.nutrients.micros ?? {}).map(([k, value]) => {
      const i = k.lastIndexOf("_");
      const suffix = i >= 0 ? k.slice(i + 1) : "";
      const known = (MICRO_UNITS as readonly string[]).includes(suffix);
      return { name: (known ? k.slice(0, i) : k).replace(/_/g, " "), unit: (known ? suffix : "mg") as MicroUnit, value };
    }),
    source: f.source, sourceNote: f.sourceNote ?? "", favorite: f.favorite,
  };
}

export type DraftErrors = Partial<Record<"name" | "servingQty" | "servingGrams" | "nutrients" | "micros", string>>;

export function validateDraft(d: FoodDraft): DraftErrors {
  const e: DraftErrors = {};
  if (!d.name.trim()) e.name = "Name is required";
  if (d.servingQty === null || !(d.servingQty > 0)) e.servingQty = "Serving must be more than 0";
  if (d.servingGrams !== null && !(d.servingGrams > 0)) e.servingGrams = "Grams must be more than 0, or blank";
  const vals = [d.calories, d.protein, d.carbs, d.fat, d.fiber];
  if (vals.some((v) => v !== null && (v < 0 || !Number.isFinite(v)))) e.nutrients = "Values can't be negative";
  const names = new Set<string>();
  for (const m of d.micros) {
    if (!m.name.trim() && m.value === null) continue;
    if (!m.name.trim()) { e.micros = "Each micronutrient needs a name"; break; }
    if (m.value === null || m.value < 0) { e.micros = `Enter a value for ${m.name}`; break; }
    const k = microKey(m.name, m.unit);
    if (names.has(k)) { e.micros = `${m.name} is listed twice`; break; }
    names.add(k);
  }
  return e;
}

/** Draft -> the stored fields of a Food (caller adds id/stamps). Assumes validateDraft passed. */
export function foodFieldsFromDraft(d: FoodDraft) {
  const micros: Record<string, number> = {};
  for (const m of d.micros) {
    if (!m.name.trim() || m.value === null) continue;
    micros[microKey(m.name, m.unit)] = m.value;
  }
  const nutrients: Nutrients = { calories: d.calories, protein: d.protein, carbs: d.carbs, fat: d.fat, fiber: d.fiber, micros };
  return {
    name: d.name.trim(),
    brand: d.brand.trim() || null,
    servingQty: d.servingQty as number,
    servingUnit: d.servingUnit,
    // grams are implied for mass units; keep the stored value only when it adds information
    servingGrams: isMassUnit(d.servingUnit) ? null : d.servingGrams,
    nutrients,
    source: d.source,
    sourceNote: d.sourceNote.trim() || null,
    favorite: d.favorite,
  };
}

export { gramsPerServing };

/** "40 s ago", "2 min ago". */
export function agoText(iso: string, now: number = Date.now()): string {
  const s = Math.max(1, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`;
}
