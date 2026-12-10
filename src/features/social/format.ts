import { daysBetween } from "@/lib/time";

/** "18 min", "1 h 5 min", "0 min". */
export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "today", "yesterday", "3 days ago". */
export function fmtDaysAgo(dateKey: string, todayKey: string): string {
  const d = daysBetween(dateKey, todayKey);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  const w = Math.floor(d / 7);
  if (d < 60) return w === 1 ? "a week ago" : `${w} weeks ago`;
  return `${Math.floor(d / 30)} months ago`;
}

export const initialOf = (name: string) => (name.trim().slice(0, 1) || "?").toUpperCase();
