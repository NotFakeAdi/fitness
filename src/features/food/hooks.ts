"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { addDays } from "@/lib/time";
import type { DateKey, Food, FoodEntry, ID, SavedMeal } from "@/lib/types";
import { sortEntries } from "@/lib/food/diary";
import { sumNutrients, type NutrientSum } from "@/lib/food/totals";
import { uuid } from "@/lib/repo";

const alive = <R extends { deletedAt: string | null }>(r: R) => !r.deletedAt;

/** All non-deleted foods (archived included; filter in the UI). undefined while loading. */
export function useFoods(): Food[] | undefined {
  return useLiveQuery(async () => (await getDb().foods.toArray()).filter(alive), []);
}

export function useFoodMap(): Map<ID, Food> | undefined {
  // Includes soft-deleted foods so saved meals can still show what they referenced.
  const all = useLiveQuery(() => getDb().foods.toArray(), []);
  return React.useMemo(() => (all ? new Map(all.map((f) => [f.id, f])) : undefined), [all]);
}

export function useMeals(): SavedMeal[] | undefined {
  return useLiveQuery(async () => (await getDb().meals.toArray()).filter(alive).sort((a, b) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") || a.name.localeCompare(b.name)), []);
}

export function useDayEntries(dateKey: DateKey): FoodEntry[] | undefined {
  return useLiveQuery(async () => sortEntries((await getDb().foodEntries.where("dateKey").equals(dateKey).toArray()).filter(alive)), [dateKey]);
}

export interface DayNutrition extends NutrientSum {
  entries: FoodEntry[];
  loading: boolean;
}

/** Today's (or any day's) totals from real entries, with unknown counts and entry count. */
export function useDayNutrition(dateKey: DateKey): DayNutrition {
  const entries = useDayEntries(dateKey);
  return React.useMemo(() => {
    const list = entries ?? [];
    return { ...sumNutrients(list), entries: list, loading: entries === undefined };
  }, [entries]);
}

/** Entries in an inclusive date range. */
export function useRangeEntries(from: DateKey, to: DateKey): FoodEntry[] | undefined {
  return useLiveQuery(async () => (await getDb().foodEntries.where("dateKey").between(from, to, true, true).toArray()).filter(alive), [from, to]);
}

export function useWeekEntries(endKey: DateKey) {
  return useRangeEntries(addDays(endKey, -6), endKey);
}

/** Every time a food was logged, newest first. */
export function useFoodHistory(foodId: ID | null): FoodEntry[] | undefined {
  return useLiveQuery(async () => {
    if (!foodId) return [];
    const rows = (await getDb().foodEntries.where("foodId").equals(foodId).toArray()).filter(alive);
    return rows.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.loggedAt.localeCompare(a.loggedAt));
  }, [foodId]);
}

/** Entries created in the last few minutes (for the "Logged again?" warning). */
export function useRecentEntries(windowMs = 2 * 60 * 1000): FoodEntry[] {
  const [since, setSince] = React.useState(() => new Date(Date.now() - windowMs).toISOString());
  React.useEffect(() => {
    const t = setInterval(() => setSince(new Date(Date.now() - windowMs).toISOString()), 15_000);
    return () => clearInterval(t);
  }, [windowMs]);
  return useLiveQuery(async () => (await getDb().foodEntries.where("updatedAt").above(since).toArray()).filter(alive), [since]) ?? [];
}

/** Group labels used recently (for suggestions). */
export function useRecentGroups(limit = 8): string[] {
  return useLiveQuery(async () => {
    const rows = await getDb().foodEntries.orderBy("loggedAt").reverse().limit(300).toArray();
    const out: string[] = [];
    for (const r of rows) if (!r.deletedAt && r.group && !out.includes(r.group)) { out.push(r.group); if (out.length >= limit) break; }
    return out;
  }, [limit]) ?? [];
}

/**
 * Idempotency key for a log action. Created when the action UI opens; stays the same
 * until `renew()` is called after a successful log, so double taps reuse it.
 */
export function useOpId(open: boolean) {
  const [id, setId] = React.useState<string>(() => uuid());
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setId(uuid());
  }
  return { id, renew: React.useCallback(() => setId(uuid()), []) };
}
