import { weekStart } from "../time";
import type { CardioEntry, DateKey, Program, ProgramDay, WorkoutSession } from "../types";
import { groupBy } from "./stats";

export const CARDIO_TYPES: CardioEntry["type"][] = ["incline walk", "elliptical", "stair master", "walk", "bike", "run", "intervals", "other"];
/** Cardio types that load the legs hard; a note is shown if a leg day is next. */
export const HARD_LEG_CARDIO: CardioEntry["type"][] = ["stair master", "intervals"];

type CardioLike = Pick<CardioEntry, "dateKey" | "type" | "durationMin"> & { deletedAt?: string | null };

export interface WeeklyCardio {
  weekStart: DateKey;
  minutes: number;
  sessions: number;
  byType: Partial<Record<CardioEntry["type"], number>>;
}

export function weeklyCardio(entries: readonly CardioLike[]): WeeklyCardio[] {
  const by = groupBy(entries.filter((e) => !e.deletedAt), (e) => weekStart(e.dateKey));
  return [...by.entries()]
    .map(([ws, xs]) => {
      const byType: WeeklyCardio["byType"] = {};
      for (const x of xs) byType[x.type] = (byType[x.type] ?? 0) + x.durationMin;
      return { weekStart: ws, minutes: xs.reduce((s, x) => s + x.durationMin, 0), sessions: xs.length, byType };
    })
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

export function minutesByType(entries: readonly CardioLike[]): { type: CardioEntry["type"]; minutes: number; sessions: number }[] {
  const by = groupBy(entries.filter((e) => !e.deletedAt), (e) => e.type);
  return [...by.entries()]
    .map(([type, xs]) => ({ type, minutes: xs.reduce((s, x) => s + x.durationMin, 0), sessions: xs.length }))
    .sort((a, b) => b.minutes - a.minutes);
}

export const isLegDay = (d: Pick<ProgramDay, "name"> | null | undefined) => !!d && /^legs/i.test(d.name.trim());

/**
 * The next programme day: the one after the last completed session's day in the
 * rotation, or the first day when nothing has been completed yet.
 */
export function nextProgramDay(
  program: Pick<Program, "days"> | null | undefined,
  sessions: readonly (Pick<WorkoutSession, "status" | "programDayOrder" | "dateKey" | "endedAt" | "startedAt"> & { deletedAt?: string | null })[],
): ProgramDay | null {
  if (!program || program.days.length === 0) return null;
  const days = [...program.days].sort((a, b) => a.order - b.order);
  const done = sessions
    .filter((s) => !s.deletedAt && s.status === "completed" && s.programDayOrder !== null)
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
      const ae = a.endedAt ?? a.startedAt ?? "", be = b.endedAt ?? b.startedAt ?? "";
      return ae < be ? -1 : ae > be ? 1 : 0;
    });
  const last = done[done.length - 1];
  if (!last) return days[0];
  const next = (last.programDayOrder! + 1) % days.length;
  return days.find((d) => d.order === next) ?? days[0];
}
