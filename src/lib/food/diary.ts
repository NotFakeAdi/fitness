import { addDays } from "../time";
import type { DateKey, FoodEntry } from "../types";
import { sumNutrients, type NutrientSum } from "./totals";

/** Chronological order (loggedAt, then createdAt). */
export function sortEntries(entries: FoodEntry[]): FoodEntry[] {
  return [...entries].sort((a, b) => (a.loggedAt === b.loggedAt ? a.createdAt.localeCompare(b.createdAt) : a.loggedAt.localeCompare(b.loggedAt)));
}

/** Distinct group labels in first-use order. */
export function groupLabels(entries: FoodEntry[]): string[] {
  const out: string[] = [];
  for (const e of sortEntries(entries)) if (e.group && !out.includes(e.group)) out.push(e.group);
  return out;
}

/** Groups in first-use order; unlabelled entries last under label null. */
export function groupEntries(entries: FoodEntry[]): { label: string | null; entries: FoodEntry[]; sum: NutrientSum }[] {
  const sorted = sortEntries(entries);
  const out: { label: string | null; entries: FoodEntry[]; sum: NutrientSum }[] = [];
  for (const label of [...groupLabels(sorted), null]) {
    const list = sorted.filter((e) => (e.group ?? null) === label);
    if (list.length) out.push({ label, entries: list, sum: sumNutrients(list) });
  }
  return out;
}

export interface DaySummary extends NutrientSum { dateKey: DateKey }

/** The 7 days ending at `endKey` (oldest first), with totals and logging completeness. */
export function weekSummary(entries: FoodEntry[], endKey: DateKey, days = 7): { days: DaySummary[]; daysLogged: number; total: NutrientSum } {
  const keys = Array.from({ length: days }, (_, i) => addDays(endKey, i - (days - 1)));
  const live = entries.filter((e) => !e.deletedAt);
  const list = keys.map((k) => ({ dateKey: k, ...sumNutrients(live.filter((e) => e.dateKey === k)) }));
  const inRange = live.filter((e) => keys.includes(e.dateKey));
  return { days: list, daysLogged: list.filter((d) => d.count > 0).length, total: sumNutrients(inRange) };
}
