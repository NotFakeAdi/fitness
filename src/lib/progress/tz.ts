import type { DateKey, ISODate } from "../types";

/** Offset (ms) of `tz` from UTC at the given instant. Asia/Kolkata -> +19 800 000. */
export function tzOffsetMs(instant: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * The UTC instant of a wall-clock date + time ("HH:MM") in a timezone.
 * zonedToIso("2026-12-10", "07:30", "Asia/Kolkata") -> "2026-12-10T02:00:00.000Z"
 */
export function zonedToIso(dateKey: DateKey, time: string, tz: string): ISODate {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  let guess = wall - tzOffsetMs(wall, tz);
  // A second pass settles DST edges.
  guess = wall - tzOffsetMs(guess, tz);
  return new Date(guess).toISOString();
}

/** "HH:MM" wall-clock time of an instant in a timezone. */
export function wallTime(instant: string | number | Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant));
}
