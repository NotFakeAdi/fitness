import { addDays } from "../time";
import type { CheckIn, DateKey } from "../types";
import { meanOf } from "./stats";
import type { DateRange } from "./range";
import { inRange } from "./range";

export type CheckInMetric = "sleepHours" | "sleepQuality" | "energy" | "soreness" | "readiness";
export const CHECKIN_METRICS: { key: CheckInMetric; label: string; unit: string; scale: boolean }[] = [
  { key: "sleepHours", label: "Sleep", unit: "h", scale: false },
  { key: "sleepQuality", label: "Sleep quality", unit: "/5", scale: true },
  { key: "energy", label: "Energy", unit: "/5", scale: true },
  { key: "soreness", label: "Soreness", unit: "/5", scale: true },
  { key: "readiness", label: "Readiness", unit: "/5", scale: true },
];

type CheckInLike = Pick<CheckIn, "dateKey" | CheckInMetric> & { deletedAt?: string | null };

export interface CheckInAverages {
  days: number;
  values: Record<CheckInMetric, number | null>;
  /** How many check-ins reported each metric. */
  counts: Record<CheckInMetric, number>;
}

/** Averages over the check-ins in a range; each metric only over check-ins that reported it. */
export function checkInAverages(checkins: readonly CheckInLike[], r: DateRange): CheckInAverages {
  const xs = checkins.filter((c) => !c.deletedAt && inRange(c.dateKey, r));
  const values = {} as Record<CheckInMetric, number | null>;
  const counts = {} as Record<CheckInMetric, number>;
  for (const { key } of CHECKIN_METRICS) {
    const vals = xs.map((c) => c[key]);
    values[key] = meanOf(vals);
    counts[key] = vals.filter((v) => v !== null && v !== undefined).length;
  }
  return { days: new Set(xs.map((c) => c.dateKey)).size, values, counts };
}

/** 7-day trailing average for a metric on each day that has a check-in. */
export function rollingCheckIn(checkins: readonly CheckInLike[], key: CheckInMetric, windowDays = 7): { dateKey: DateKey; value: number | null; avg: number | null }[] {
  const xs = checkins.filter((c) => !c.deletedAt).sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1));
  return xs.map((c) => {
    const from = addDays(c.dateKey, -(windowDays - 1));
    const window = xs.filter((o) => o.dateKey >= from && o.dateKey <= c.dateKey).map((o) => o[key]);
    return { dateKey: c.dateKey, value: c[key] ?? null, avg: meanOf(window) };
  });
}

/** The live check-in for a date (one per day; if duplicates exist, the most recently updated). */
export function checkInFor<T extends CheckInLike & { updatedAt?: string }>(checkins: readonly T[], dateKey: DateKey): T | null {
  const xs = checkins.filter((c) => !c.deletedAt && c.dateKey === dateKey);
  if (xs.length === 0) return null;
  return xs.sort((a, b) => ((a.updatedAt ?? "") < (b.updatedAt ?? "") ? 1 : -1))[0];
}
