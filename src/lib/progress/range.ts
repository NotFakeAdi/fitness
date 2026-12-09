import { addDays, daysBetween, monthStart, weekStart } from "../time";
import type { DateKey } from "../types";

/** Inclusive calendar range of date keys. */
export interface DateRange {
  start: DateKey;
  end: DateKey;
}

export type RangePreset = "4w" | "12w" | "6m" | "1y" | "all" | "custom";

export const RANGE_PRESETS: { value: RangePreset; label: string; long: string }[] = [
  { value: "4w", label: "4W", long: "Last 4 weeks" },
  { value: "12w", label: "12W", long: "Last 12 weeks" },
  { value: "6m", label: "6M", long: "Last 6 months" },
  { value: "1y", label: "1Y", long: "Last 12 months" },
  { value: "all", label: "All", long: "All time" },
  { value: "custom", label: "Custom", long: "Custom range" },
];

/** Add whole calendar months to a date key, clamping the day (31 Mar - 1 month = 28/29 Feb). */
export function addMonths(key: DateKey, n: number): DateKey {
  const [y, m, d] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12; // 0-based
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(d, last);
  return `${String(ny).padStart(4, "0")}-${String(nm + 1).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

export function monthEnd(key: DateKey): DateKey {
  return addDays(addMonths(monthStart(key), 1), -1);
}

/**
 * Resolve a preset to a concrete range ending today.
 * "all" starts at the earliest record (or today when there is none).
 */
export function resolveRange(
  preset: RangePreset,
  today: DateKey,
  opts: { custom?: DateRange | null; earliest?: DateKey | null } = {},
): DateRange {
  switch (preset) {
    case "4w": return { start: addDays(today, -27), end: today };
    case "12w": return { start: addDays(today, -83), end: today };
    case "6m": return { start: addDays(addMonths(today, -6), 1), end: today };
    case "1y": return { start: addDays(addMonths(today, -12), 1), end: today };
    case "all": {
      const e = opts.earliest && opts.earliest < today ? opts.earliest : today;
      return { start: e, end: today };
    }
    case "custom": {
      const c = opts.custom;
      if (!c) return { start: addDays(today, -27), end: today };
      return c.start <= c.end ? c : { start: c.end, end: c.start };
    }
  }
}

/** Number of days in an inclusive range. */
export const rangeDays = (r: DateRange) => daysBetween(r.start, r.end) + 1;

/** The range of the same length that ends the day before `r` starts. */
export function previousRange(r: DateRange): DateRange {
  const len = rangeDays(r);
  return { start: addDays(r.start, -len), end: addDays(r.start, -1) };
}

export const inRange = (key: DateKey, r: DateRange) => key >= r.start && key <= r.end;

export function eachDay(r: DateRange): DateKey[] {
  const out: DateKey[] = [];
  for (let k = r.start; k <= r.end; k = addDays(k, 1)) out.push(k);
  return out;
}

/** Monday-based week starts touching the range, oldest first. */
export function eachWeek(r: DateRange): DateKey[] {
  const out: DateKey[] = [];
  for (let k = weekStart(r.start); k <= r.end; k = addDays(k, 7)) out.push(k);
  return out;
}

export function weekRange(anyDay: DateKey): DateRange {
  const s = weekStart(anyDay);
  return { start: s, end: addDays(s, 6) };
}

export function monthRange(anyDay: DateKey): DateRange {
  const s = monthStart(anyDay);
  return { start: s, end: monthEnd(s) };
}

/** Clip a range so it never ends after `today` (for "days so far" maths). */
export function clipToToday(r: DateRange, today: DateKey): DateRange {
  return r.end > today ? { start: r.start, end: today < r.start ? r.start : today } : r;
}
