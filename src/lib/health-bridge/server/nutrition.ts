import { entryNutrients } from "../../food/totals";
import type { FoodEntry } from "../../types";
import type { HealthPullItem } from "../contract";
import { round } from "./parse";

export type NutritionItem = Extract<HealthPullItem, { kind: "nutrition" }>;

/** The food_entries columns the bridge reads. */
export interface FoodEntryLite {
  date_key: string;
  logged_at: string;
  group_label: string | null;
  quantity: number;
  unit: FoodEntry["unit"];
  snapshot: FoodEntry["snapshot"];
  deleted_at: string | null;
}

/** Entries without a meal label are grouped under this one. */
export const DEFAULT_SLOT = "Food";

const slotKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "food";

/**
 * One nutrition item per (day, meal slot), using the same maths as the app (entryNutrients on
 * the frozen snapshot). Slots match case-insensitively; the label is the first spelling seen.
 * `date` is the latest logged_at of the slot, formatted by `formatTime` (ISO with offset).
 * A slot whose calories are all unknown is skipped (Health needs a number, Dusk never guesses).
 * Unknown macros count as 0 in the slot total; fiber stays null when no entry reports it.
 * id: `nut:<date>:<slot-key>`, e.g. "nut:2026-12-10:breakfast".
 */
export function aggregateNutrition(entries: FoodEntryLite[], formatTime: (ms: number) => string): NutritionItem[] {
  interface Acc { date: string; label: string; key: string; lastMs: number; kcal: number | null; p: number; c: number; f: number; fiber: number | null }
  const byKey = new Map<string, Acc>();
  for (const e of entries) {
    if (e.deleted_at) continue;
    const date = e.date_key.slice(0, 10);
    const label = (e.group_label ?? "").trim().slice(0, 60) || DEFAULT_SLOT;
    const key = `${date}:${slotKey(label)}`;
    let acc = byKey.get(key);
    if (!acc) {
      acc = { date, label, key, lastMs: 0, kcal: null, p: 0, c: 0, f: 0, fiber: null };
      byKey.set(key, acc);
    }
    const n = entryNutrients({ snapshot: e.snapshot, quantity: Number(e.quantity), unit: e.unit } as FoodEntry);
    if (n.calories != null) acc.kcal = (acc.kcal ?? 0) + n.calories;
    acc.p += n.protein ?? 0;
    acc.c += n.carbs ?? 0;
    acc.f += n.fat ?? 0;
    if (n.fiber != null) acc.fiber = (acc.fiber ?? 0) + n.fiber;
    const t = Date.parse(e.logged_at);
    if (Number.isFinite(t) && t > acc.lastMs) acc.lastMs = t;
  }

  const out: NutritionItem[] = [];
  for (const a of [...byKey.values()].sort((x, y) => (x.date === y.date ? x.lastMs - y.lastMs : x.date < y.date ? -1 : 1))) {
    if (a.kcal == null) continue;
    out.push({
      kind: "nutrition",
      id: `nut:${a.key}`,
      date: formatTime(a.lastMs),
      kcal: round(a.kcal),
      proteinG: round(a.p, 1),
      carbsG: round(a.c, 1),
      fatG: round(a.f, 1),
      fiberG: a.fiber == null ? null : round(a.fiber, 1),
      label: a.label,
    });
  }
  return out;
}
