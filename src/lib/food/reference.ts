import { repo } from "../repo";
import { getDb } from "../db";
import type { Food } from "../types";
import { archiveFood, createFood, type FoodFields } from "./actions";

/**
 * Links between the bundled common-food library (./common-foods, lazy-loaded) and the
 * user's own foods. This file holds no data, so it is cheap to import anywhere.
 *
 * A reference food becomes a normal synced Food the first time it is logged (or edited and
 * saved). The copy remembers where it came from in sourceNote ("Common foods · ref-paneer"),
 * the same way Open Food Facts imports keep their barcode, so it is reused afterwards.
 */

export const isRefId = (id: string) => id.startsWith("ref-");

/** The reference id a saved food was copied from, if any. */
export function refIdOf(food: Pick<Food, "sourceNote">): string | null {
  const m = /^Common foods · (ref-[a-z0-9-]+)\b/.exec(food.sourceNote ?? "");
  return m ? m[1] : null;
}

/** A live (not deleted) user food copied from this reference id. Archived ones count, but lose to live ones. */
export function findFoodByRef<F extends Pick<Food, "sourceNote" | "deletedAt" | "archived">>(foods: F[], refId: string): F | null {
  let archived: F | null = null;
  for (const f of foods) {
    if (f.deletedAt || refIdOf(f) !== refId) continue;
    if (!f.archived) return f;
    archived ??= f;
  }
  return archived;
}

const fieldsOf = (f: Food): FoodFields => ({
  name: f.name, brand: f.brand, servingQty: f.servingQty, servingUnit: f.servingUnit, servingGrams: f.servingGrams,
  nutrients: { ...f.nutrients, micros: { ...f.nutrients.micros } }, source: f.source, sourceNote: f.sourceNote, favorite: f.favorite,
});

/**
 * Persist an in-memory reference food (id "ref-…") as the user's own food, or reuse the copy
 * saved before (an archived copy is brought back). Real foods are returned unchanged.
 */
export async function ensureSavedFood(food: Food): Promise<{ food: Food; created: boolean }> {
  if (!isRefId(food.id)) return { food, created: false };
  let saved = food;
  let created = false;
  await repo.batch(["foods"], async () => {
    const existing = findFoodByRef(await getDb().foods.toArray(), food.id);
    if (existing) {
      saved = existing.archived ? (await archiveFood(existing.id, false)) ?? existing : existing;
    } else {
      saved = await createFood(fieldsOf(food));
      created = true;
    }
  });
  return { food: saved, created };
}
