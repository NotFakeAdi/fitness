import { addDays, monthStart, weekStart } from "../time";
import type { CardioEntry, DateKey, WorkoutSession, WorkoutStatus } from "../types";
import type { DateRange } from "./range";
import { inRange, monthEnd } from "./range";

type Dated = { id: string; dateKey: DateKey; deletedAt?: string | null };

export interface CalendarInput {
  sessions: readonly (Dated & Pick<WorkoutSession, "name" | "status">)[];
  foodEntries: readonly Dated[];
  bodyweights: readonly (Dated & { weightKg: number })[];
  cardio: readonly (Dated & Pick<CardioEntry, "durationMin" | "type">)[];
  checkins: readonly Dated[];
  measurements?: readonly Dated[];
  photos?: readonly Dated[];
}

export interface DayAgg {
  dateKey: DateKey;
  workouts: { id: string; name: string; status: WorkoutStatus }[];
  foodEntries: number;
  weighIns: number;
  cardioMin: number;
  cardioSessions: number;
  checkIn: boolean;
  measurements: number;
  photos: number;
}

export const emptyDay = (dateKey: DateKey): DayAgg => ({
  dateKey, workouts: [], foodEntries: 0, weighIns: 0, cardioMin: 0, cardioSessions: 0, checkIn: false, measurements: 0, photos: 0,
});

export const hasActivity = (d: DayAgg) =>
  d.workouts.length > 0 || d.foodEntries > 0 || d.weighIns > 0 || d.cardioSessions > 0 || d.checkIn || d.measurements > 0 || d.photos > 0;

/**
 * Per-day markers. Only days with at least one record are present in the map.
 * Scheduled (not started) sessions and soft-deleted records are ignored.
 */
export function aggregateDays(input: CalendarInput, range?: DateRange): Map<DateKey, DayAgg> {
  const m = new Map<DateKey, DayAgg>();
  const day = (k: DateKey) => {
    let d = m.get(k);
    if (!d) { d = emptyDay(k); m.set(k, d); }
    return d;
  };
  const ok = <T extends Dated>(x: T) => !x.deletedAt && (!range || inRange(x.dateKey, range));
  for (const s of input.sessions) if (ok(s) && s.status !== "scheduled") day(s.dateKey).workouts.push({ id: s.id, name: s.name, status: s.status });
  for (const f of input.foodEntries) if (ok(f)) day(f.dateKey).foodEntries++;
  for (const b of input.bodyweights) if (ok(b)) day(b.dateKey).weighIns++;
  for (const c of input.cardio) if (ok(c)) { const d = day(c.dateKey); d.cardioMin += c.durationMin; d.cardioSessions++; }
  for (const c of input.checkins) if (ok(c)) day(c.dateKey).checkIn = true;
  for (const x of input.measurements ?? []) if (ok(x)) day(x.dateKey).measurements++;
  for (const x of input.photos ?? []) if (ok(x)) day(x.dateKey).photos++;
  return m;
}

/** Monday-first weeks covering the month that contains `anyDay` (4-6 rows of 7 keys). */
export function monthGrid(anyDay: DateKey): DateKey[][] {
  const first = monthStart(anyDay);
  const last = monthEnd(first);
  const weeks: DateKey[][] = [];
  for (let ws = weekStart(first); ws <= last; ws = addDays(ws, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(ws, i)));
  }
  return weeks;
}

/** Worst-first status used to colour a day with several sessions. */
export function dayWorkoutStatus(d: DayAgg): WorkoutStatus | null {
  if (d.workouts.length === 0) return null;
  const order: WorkoutStatus[] = ["completed", "in_progress", "paused", "interrupted", "abandoned"];
  for (const s of order) if (d.workouts.some((w) => w.status === s)) return s;
  return d.workouts[0].status;
}
