import type { DateKey } from "./types";

export const DEFAULT_TZ = "Asia/Kolkata";

/** Calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function dateKeyOf(instant: Date | string | number, tz: string = DEFAULT_TZ): DateKey {
  const d = new Date(instant);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const todayKey = (tz: string = DEFAULT_TZ) => dateKeyOf(new Date(), tz);

/** Pure calendar arithmetic on date keys (no timezone involved). */
export function addDays(key: DateKey, n: number): DateKey {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(a: DateKey, b: DateKey): number {
  const toUtc = (k: DateKey) => { const [y, m, d] = k.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Monday-based week start for a date key. */
export function weekStart(key: DateKey): DateKey {
  const [y, m, d] = key.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sun
  return addDays(key, -((dow + 6) % 7));
}

export function monthStart(key: DateKey): DateKey {
  return key.slice(0, 8) + "01";
}

export function formatDateKey(key: DateKey, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatTime(instant: string | Date, tz: string = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(instant));
}

export function formatDateTime(instant: string | Date, tz: string = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(instant));
}

/** "1:05:09" or "5:09" */
export function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Programme week (1-based) for a date, or null before the start. */
export function programWeek(startDate: DateKey, date: DateKey): number | null {
  const diff = daysBetween(startDate, date);
  if (diff < 0) return null;
  return Math.floor(diff / 7) + 1;
}
