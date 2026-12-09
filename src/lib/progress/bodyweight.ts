import { addDays, daysBetween, weekStart } from "../time";
import type { BodyweightEntry, DateKey } from "../types";
import { groupBy, linearRegression, mean } from "./stats";
import type { DateRange } from "./range";
import { inRange } from "./range";

export type WeighIn = Pick<BodyweightEntry, "dateKey" | "measuredAt" | "weightKg"> & { deletedAt?: string | null };

export interface DailyWeight {
  dateKey: DateKey;
  /** Mean of that day's weigh-ins (several on one day count once). */
  weightKg: number;
  count: number;
}

export interface WeeklyWeight {
  /** Monday of the week. */
  weekStart: DateKey;
  /** Mean of the daily means in the week. */
  avgKg: number;
  /** Days in the week with at least one weigh-in. */
  days: number;
  /** Individual weigh-ins in the week. */
  count: number;
}

const live = <T extends { deletedAt?: string | null }>(xs: readonly T[]) => xs.filter((x) => !x.deletedAt);

/** One value per day (the mean of that day's weigh-ins), oldest first. */
export function dailyWeights(entries: readonly WeighIn[]): DailyWeight[] {
  const by = groupBy(live(entries), (e) => e.dateKey);
  return [...by.entries()]
    .map(([dateKey, xs]) => ({ dateKey, weightKg: mean(xs.map((x) => x.weightKg))!, count: xs.length }))
    .sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1));
}

/**
 * Weekly (Monday-Sunday) averages of the daily means. Weeks without a weigh-in
 * are absent (never interpolated).
 */
export function weeklyAverages(entries: readonly WeighIn[]): WeeklyWeight[] {
  const daily = dailyWeights(entries);
  const by = groupBy(daily, (d) => weekStart(d.dateKey));
  return [...by.entries()]
    .map(([ws, days]) => ({
      weekStart: ws,
      avgKg: mean(days.map((d) => d.weightKg))!,
      days: days.length,
      count: days.reduce((s, d) => s + d.count, 0),
    }))
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

/**
 * Trailing average over `windowDays` calendar days, evaluated on each day that
 * has a weigh-in. Missing days are skipped, not filled.
 */
export function rollingAverage(daily: readonly DailyWeight[], windowDays = 7): { dateKey: DateKey; avgKg: number; n: number }[] {
  return daily.map((d, i) => {
    const from = addDays(d.dateKey, -(windowDays - 1));
    const xs: number[] = [];
    for (let j = i; j >= 0 && daily[j].dateKey >= from; j--) xs.push(daily[j].weightKg);
    return { dateKey: d.dateKey, avgKg: mean(xs)!, n: xs.length };
  });
}

export interface WeightRate {
  kgPerWeek: number;
  pctPerWeek: number;
  from: WeeklyWeight;
  to: WeeklyWeight;
  weeks: number;
}

/** Rate between two weekly averages, divided by the number of weeks between them. */
export function rateBetween(from: WeeklyWeight, to: WeeklyWeight): WeightRate | null {
  const weeks = daysBetween(from.weekStart, to.weekStart) / 7;
  if (weeks <= 0) return null;
  const kgPerWeek = (to.avgKg - from.avgKg) / weeks;
  return { kgPerWeek, pctPerWeek: (kgPerWeek / from.avgKg) * 100, from, to, weeks };
}

/**
 * Rate of change from weekly averages: latest week vs the week `lookbackWeeks`
 * earlier (or the closest earlier week that has data, never further back than
 * `maxLookbackWeeks`). Null when there are not two weeks to compare.
 */
export function rateOfChange(weekly: readonly WeeklyWeight[], lookbackWeeks = 1, maxLookbackWeeks = 4): WeightRate | null {
  if (weekly.length < 2) return null;
  const to = weekly[weekly.length - 1];
  const target = addDays(to.weekStart, -7 * lookbackWeeks);
  const limit = addDays(to.weekStart, -7 * Math.max(lookbackWeeks, maxLookbackWeeks));
  // Prefer the exact target week; otherwise the nearest earlier week within the limit.
  const earlier = weekly.slice(0, -1).filter((w) => w.weekStart >= limit);
  if (earlier.length === 0) return null;
  const exact = earlier.find((w) => w.weekStart === target);
  const from = exact ?? [...earlier].sort((a, b) => Math.abs(daysBetween(a.weekStart, target)) - Math.abs(daysBetween(b.weekStart, target)))[0];
  return rateBetween(from, to);
}

export interface WeightTrend {
  kgPerWeek: number;
  /** As % of the fitted value at the start of the range. */
  pctPerWeek: number;
  r2: number;
  n: number;
  /** Fitted weight on a given day. */
  at: (dateKey: DateKey) => number;
  origin: DateKey;
}

/** Least-squares straight line through the daily weights (x = days). */
export function weightTrend(daily: readonly DailyWeight[]): WeightTrend | null {
  if (daily.length < 2) return null;
  const origin = daily[0].dateKey;
  const reg = linearRegression(daily.map((d) => ({ x: daysBetween(origin, d.dateKey), y: d.weightKg })));
  if (!reg) return null;
  const kgPerWeek = reg.slope * 7;
  return {
    kgPerWeek,
    pctPerWeek: reg.intercept ? (kgPerWeek / reg.intercept) * 100 : 0,
    r2: reg.r2,
    n: reg.n,
    at: (k: DateKey) => reg.at(daysBetween(origin, k)),
    origin,
  };
}

/** Distinct days with a weigh-in in the Monday-Sunday week containing `today`. */
export function weighInDaysThisWeek(entries: readonly WeighIn[], today: DateKey): number {
  const ws = weekStart(today);
  const r = { start: ws, end: addDays(ws, 6) };
  return new Set(live(entries).filter((e) => inRange(e.dateKey, r)).map((e) => e.dateKey)).size;
}

export function entriesInRange<T extends { dateKey: DateKey; deletedAt?: string | null }>(xs: readonly T[], r: DateRange): T[] {
  return xs.filter((x) => !x.deletedAt && inRange(x.dateKey, r));
}

export interface GoalProgress {
  startKg: number;
  currentKg: number;
  goalKg: number;
  /** Signed kg still to go (goal - current). */
  remainingKg: number;
  /** Fraction of the distance covered, clamped to 0..1. */
  fraction: number;
  direction: "lose" | "gain" | "hold";
  /** Weeks to goal at the given rate, only when moving towards it. */
  etaWeeks: number | null;
}

export function goalProgress(startKg: number, currentKg: number, goalKg: number, kgPerWeek: number | null): GoalProgress {
  const total = goalKg - startKg;
  const done = currentKg - startKg;
  const direction = total < 0 ? "lose" : total > 0 ? "gain" : "hold";
  const fraction = total === 0 ? 1 : Math.max(0, Math.min(1, done / total));
  const remainingKg = goalKg - currentKg;
  let etaWeeks: number | null = null;
  if (kgPerWeek && remainingKg !== 0 && Math.sign(kgPerWeek) === Math.sign(remainingKg)) {
    etaWeeks = remainingKg / kgPerWeek;
  }
  return { startKg, currentKg, goalKg, remainingKg, fraction, direction, etaWeeks };
}

/** True when the weekly loss is faster than `limitPct` % of bodyweight per week. */
export const isFastLoss = (rate: WeightRate | null, limitPct = 1) => !!rate && rate.pctPerWeek < -limitPct;
