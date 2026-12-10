/**
 * Apple Health daily summaries (received through the Shortcuts bridge): small,
 * pure helpers for the Home strip and the Progress trends. Days without a value
 * stay null; nothing is ever filled in as 0.
 */
import { addDays } from "../time";
import type { DateKey, HealthDaily } from "../types";
import { meanOf } from "./stats";

export type HealthMetric = "steps" | "sleepMin" | "restingHr" | "hrvMs";

export const HEALTH_METRICS: { key: HealthMetric; label: string; short: string; unit: string; decimals: number; lowerIsBetter?: boolean }[] = [
  { key: "steps", label: "Steps", short: "Steps", unit: "", decimals: 0 },
  { key: "sleepMin", label: "Sleep", short: "Sleep", unit: "h", decimals: 1 },
  { key: "restingHr", label: "Resting heart rate", short: "Resting HR", unit: "bpm", decimals: 0, lowerIsBetter: true },
  { key: "hrvMs", label: "Heart rate variability", short: "HRV", unit: "ms", decimals: 0 },
];

type HealthLike = Pick<HealthDaily, "dateKey" | HealthMetric> & { deletedAt?: string | null };

const valid = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** One row per day (the newest wins if a day appears twice), soft-deleted rows dropped. */
function byDay(rows: readonly HealthLike[]): Map<DateKey, HealthLike> {
  const m = new Map<DateKey, HealthLike>();
  for (const r of rows) if (!r.deletedAt) m.set(r.dateKey, r);
  return m;
}

export interface RecentValue { value: number; dateKey: DateKey }

/**
 * The latest value of each metric within the last `days` days (today included).
 * `any` is false when nothing recent exists, so callers can render nothing.
 */
export function recentHealth(rows: readonly HealthLike[], today: DateKey, days = 3): { values: Record<HealthMetric, RecentValue | null>; any: boolean } {
  const map = byDay(rows);
  const values = {} as Record<HealthMetric, RecentValue | null>;
  let any = false;
  for (const { key } of HEALTH_METRICS) {
    values[key] = null;
    for (let i = 0; i < days; i++) {
      const d = addDays(today, -i);
      const v = map.get(d)?.[key];
      if (valid(v)) {
        values[key] = { value: v, dateKey: d };
        any = true;
        break;
      }
    }
  }
  return { values, any };
}

/** `days` consecutive days ending at `end` (oldest first), null where nothing was received. */
export function healthWindow(rows: readonly HealthLike[], metric: HealthMetric, end: DateKey, days: number): { dateKey: DateKey; value: number | null }[] {
  const map = byDay(rows);
  const out: { dateKey: DateKey; value: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(end, -i);
    const v = map.get(d)?.[metric];
    out.push({ dateKey: d, value: valid(v) ? v : null });
  }
  return out;
}

/** Mean over the days that have a value, and how many did. */
export function healthAverage(series: readonly { value: number | null }[]): { value: number | null; days: number } {
  const vals = series.map((s) => s.value);
  return { value: meanOf(vals), days: vals.filter((v) => v !== null).length };
}

/** True when any metric has a value in the last `days` days. */
export function hasRecentHealth(rows: readonly HealthLike[], today: DateKey, days = 30): boolean {
  const start = addDays(today, -(days - 1));
  return rows.some((r) => !r.deletedAt && r.dateKey >= start && r.dateKey <= today && HEALTH_METRICS.some((m) => valid(r[m.key])));
}

/** Display value: sleep minutes become hours, the rest is as stored. */
export const healthDisplay = (metric: HealthMetric, v: number): number => (metric === "sleepMin" ? v / 60 : v);
