import { getDb } from "../db";
import { repo, nowIso, uuid } from "../repo";
import type { DateKey, Food, FoodEntry, FoodUnit, ID, Nutrients, SavedMeal } from "../types";
import { snapshotOf } from "./foods";
import { quantityFactor } from "./units";

/**
 * Food writes. Everything goes through lib/repo.ts (stamps + outbox).
 * Logging is idempotent on clientOpId: the foodEntries table has a UNIQUE index on it,
 * so a double tap that reuses the same id can never create two entries.
 */

export type LogResult =
  | { status: "ok"; entries: FoodEntry[] }
  | { status: "duplicate" }
  | { status: "invalid"; reason: string };

const isConstraint = (e: unknown) => {
  const err = e as { name?: string; inner?: { name?: string }; failures?: { name?: string }[] } | null;
  return (
    err?.name === "ConstraintError" ||
    err?.inner?.name === "ConstraintError" ||
    (Array.isArray(err?.failures) && err.failures.some((f) => f?.name === "ConstraintError"))
  );
};

async function opIdUsed(clientOpId: string) {
  return (await getDb().foodEntries.where("clientOpId").equals(clientOpId).count()) > 0;
}

// ------------------------------------------------------------------ foods

export type FoodFields = Pick<Food, "name" | "brand" | "servingQty" | "servingUnit" | "servingGrams" | "nutrients" | "source" | "sourceNote" | "favorite">;

export async function createFood(fields: FoodFields): Promise<Food> {
  return repo.create("foods", { ...fields, archived: false, lastUsedAt: null });
}

/** Edits the saved food only. Logged entries keep their own snapshot and never change. */
export async function updateFood(id: ID, patch: Partial<FoodFields & Pick<Food, "archived">>) {
  return repo.update("foods", id, patch);
}

export async function duplicateFood(food: Food): Promise<Food> {
  return createFood({
    name: `${food.name} (copy)`,
    brand: food.brand,
    servingQty: food.servingQty,
    servingUnit: food.servingUnit,
    servingGrams: food.servingGrams,
    nutrients: { ...food.nutrients, micros: { ...food.nutrients.micros } },
    source: food.source,
    sourceNote: food.sourceNote,
    favorite: false,
  });
}

export const setFavorite = (id: ID, favorite: boolean) => repo.update("foods", id, { favorite });
export const archiveFood = (id: ID, archived = true) => repo.update("foods", id, { archived });
export const deleteFood = (id: ID) => repo.remove("foods", id);
export const restoreFood = (id: ID) => repo.restore("foods", id);

// ------------------------------------------------------------------ logging

export interface LogFoodInput {
  food: Food;
  quantity: number;
  unit: FoodUnit;
  dateKey: DateKey;
  group?: string | null;
  clientOpId: string;
  mealId?: ID | null;
}

function buildEntry(i: LogFoodInput, clientOpId: string): Omit<FoodEntry, "id" | "createdAt" | "updatedAt" | "deletedAt" | "rev"> {
  return {
    dateKey: i.dateKey,
    // The real time of the action; dateKey decides which diary day it belongs to.
    loggedAt: nowIso(),
    foodId: i.food.id,
    mealId: i.mealId ?? null,
    group: i.group?.trim() || null,
    quantity: i.quantity,
    unit: i.unit,
    snapshot: snapshotOf(i.food),
    clientOpId,
  };
}

function checkQty(food: Food, quantity: number, unit: FoodUnit): string | null {
  if (!Number.isFinite(quantity) || !(quantity > 0)) return "Quantity must be more than 0";
  if (quantityFactor(food, quantity, unit) === null) return `${food.name} can't be logged in ${unit}`;
  return null;
}

/** Log one food. Returns "duplicate" (no write) when this clientOpId was already used. */
export async function logFood(input: LogFoodInput): Promise<LogResult> {
  const bad = checkQty(input.food, input.quantity, input.unit);
  if (bad) return { status: "invalid", reason: bad };
  if (await opIdUsed(input.clientOpId)) return { status: "duplicate" };
  try {
    let entry!: FoodEntry;
    await repo.batch(["foodEntries", "foods"], async () => {
      entry = await repo.create("foodEntries", buildEntry(input, input.clientOpId));
      await repo.update("foods", input.food.id, { lastUsedAt: entry.createdAt });
    });
    return { status: "ok", entries: [entry] };
  } catch (e) {
    if (isConstraint(e)) return { status: "duplicate" };
    throw e;
  }
}

export interface QuickAddInput {
  name?: string | null;
  nutrients: Omit<Nutrients, "micros"> & { micros?: Record<string, number> };
  dateKey: DateKey;
  group?: string | null;
  clientOpId: string;
}

/** Calories/macros without a saved food. foodId null, source manual, 1 serving. */
export async function quickAdd(input: QuickAddInput): Promise<LogResult> {
  const n = input.nutrients;
  const vals = [n.calories, n.protein, n.carbs, n.fat, n.fiber];
  if (vals.every((v) => v === null || v === undefined)) return { status: "invalid", reason: "Enter at least one value" };
  if (vals.some((v) => v !== null && v !== undefined && (v < 0 || !Number.isFinite(v)))) return { status: "invalid", reason: "Values can't be negative" };
  if (await opIdUsed(input.clientOpId)) return { status: "duplicate" };
  try {
    const entry = (await repo.create("foodEntries", {
      dateKey: input.dateKey,
      loggedAt: nowIso(),
      foodId: null,
      mealId: null,
      group: input.group?.trim() || null,
      quantity: 1,
      unit: "serving",
      snapshot: {
        name: input.name?.trim() || "Quick add",
        brand: null,
        servingQty: 1,
        servingUnit: "serving",
        servingGrams: null,
        nutrients: {
          calories: n.calories ?? null, protein: n.protein ?? null, carbs: n.carbs ?? null,
          fat: n.fat ?? null, fiber: n.fiber ?? null, micros: { ...(n.micros ?? {}) },
        },
        source: "manual",
      },
      clientOpId: input.clientOpId,
    })) as FoodEntry;
    return { status: "ok", entries: [entry] };
  } catch (e) {
    if (isConstraint(e)) return { status: "duplicate" };
    throw e;
  }
}

/** Item quantities times a portion factor (×0.5, ×1.5…), rounded to 2 decimals. */
export function scaleMealItems<T extends { quantity: number }>(items: T[], scale = 1): T[] {
  if (scale === 1) return items;
  return items.map((it) => ({ ...it, quantity: Math.round(it.quantity * scale * 100) / 100 }));
}

/**
 * Log a whole saved meal (preset) in one transaction, optionally scaled by a portion factor. Each item becomes its own entry with
 * mealId and its own snapshot. Item op ids derive from the action's clientOpId, so a
 * repeated action is rejected as a whole.
 */
export async function logMeal(input: {
  meal: SavedMeal;
  foods: Map<ID, Food> | Record<ID, Food>;
  dateKey: DateKey;
  group?: string | null;
  clientOpId: string;
  /** Portion factor applied to every item (default 1). */
  scale?: number;
}): Promise<LogResult> {
  const get = (id: ID) => (input.foods instanceof Map ? input.foods.get(id) : input.foods[id]);
  const scale = input.scale ?? 1;
  if (!Number.isFinite(scale) || !(scale > 0)) return { status: "invalid", reason: "Portion must be more than 0" };
  const items = scaleMealItems(input.meal.items, scale);
  if (items.length === 0) return { status: "invalid", reason: "This meal has no items" };
  for (const it of items) {
    const f = get(it.foodId);
    if (!f) return { status: "invalid", reason: "A food in this meal no longer exists" };
    const bad = checkQty(f, it.quantity, it.unit);
    if (bad) return { status: "invalid", reason: bad };
  }
  if (await opIdUsed(`${input.clientOpId}:0`)) return { status: "duplicate" };
  const group = input.group === undefined ? input.meal.name : input.group;
  try {
    const out: FoodEntry[] = [];
    await repo.batch(["foodEntries", "foods", "meals"], async () => {
      const t = nowIso();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const food = get(it.foodId)!;
        const e = (await repo.create("foodEntries", buildEntry(
          { food, quantity: it.quantity, unit: it.unit, dateKey: input.dateKey, group, clientOpId: input.clientOpId, mealId: input.meal.id },
          `${input.clientOpId}:${i}`,
        ))) as FoodEntry;
        out.push(e);
        await repo.update("foods", food.id, { lastUsedAt: t });
      }
      await repo.update("meals", input.meal.id, { lastUsedAt: t });
    });
    return { status: "ok", entries: out };
  } catch (e) {
    if (isConstraint(e)) return { status: "duplicate" };
    throw e;
  }
}

// ------------------------------------------------------------------ entries

export async function updateEntry(entry: FoodEntry, patch: Partial<Pick<FoodEntry, "quantity" | "unit" | "group" | "dateKey">>) {
  const quantity = patch.quantity ?? entry.quantity;
  const unit = patch.unit ?? entry.unit;
  if (!(quantity > 0)) throw new Error("Quantity must be more than 0");
  if (quantityFactor(entry.snapshot, quantity, unit) === null) throw new Error(`Can't use ${unit} for this food`);
  const p: Partial<FoodEntry> = { ...patch };
  if ("group" in patch) p.group = patch.group?.trim() || null;
  return repo.update("foodEntries", entry.id, p) ;
}

/** Quick-add entries: edit the nutrient values themselves (they have no saved food). */
export async function updateQuickAdd(entry: FoodEntry, name: string, n: Omit<Nutrients, "micros">) {
  return repo.update("foodEntries", entry.id, {
    snapshot: { ...entry.snapshot, name: name.trim() || "Quick add", nutrients: { ...n, micros: entry.snapshot.nutrients.micros ?? {} } },
  }) ;
}

export const deleteEntry = (id: ID) => repo.remove("foodEntries", id);
export const restoreEntry = (id: ID) => repo.restore("foodEntries", id);

export async function deleteEntries(ids: ID[]) {
  await repo.batch(["foodEntries"], async () => { for (const id of ids) await repo.remove("foodEntries", id); });
}
export async function restoreEntries(ids: ID[]) {
  await repo.batch(["foodEntries"], async () => { for (const id of ids) await repo.restore("foodEntries", id); });
}

// ------------------------------------------------------------------ saved meals

export type MealFields = Pick<SavedMeal, "name" | "items" | "favorite">;

export function validateMeal(m: MealFields, foods: Map<ID, Food>): string | null {
  if (!m.name.trim()) return "Name the meal";
  if (m.items.length === 0) return "Add at least one food";
  for (const it of m.items) {
    const f = foods.get(it.foodId);
    if (!f) return "A food in this meal no longer exists";
    if (!(it.quantity > 0)) return `Enter a quantity for ${f.name}`;
    if (quantityFactor(f, it.quantity, it.unit) === null) return `${f.name} can't be measured in ${it.unit}`;
  }
  return null;
}

export const createMeal = (m: MealFields) =>
  repo.create("meals", { name: m.name.trim(), items: m.items.map((i) => ({ ...i })), favorite: m.favorite, lastUsedAt: null });
export const updateMeal = (id: ID, m: Partial<MealFields>) =>
  repo.update("meals", id, { ...m, ...(m.name !== undefined ? { name: m.name.trim() } : {}) });
export const deleteMeal = (id: ID) => repo.remove("meals", id);
export const restoreMeal = (id: ID) => repo.restore("meals", id);

export const newOpId = () => uuid();
