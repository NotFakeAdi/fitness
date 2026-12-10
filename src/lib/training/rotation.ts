import { programWeek } from "@/lib/time";
import type { DateKey, Program, ProgramDay, WorkoutSession } from "@/lib/types";

/**
 * Sequence-based SUGGESTION (pure). The user always decides which day to do; this only says
 * which one is suggested.
 *
 *  - The suggestion is the day after the last completed/abandoned programme session in rotation
 *    order (whatever the user actually did last), regardless of the calendar weekday.
 *  - `doneToday` reports a programme session (lift OR rest day) already finished today. The UI uses
 *    it only for a gentle "You already trained today, start anyway?" confirm, never a block.
 *  - The rest day is a normal step in the rotation. "Log rest day" (any time) records a lightweight
 *    completed session (no exercises, programDayId = the rest day), so the suggestion moves on.
 *  - Custom / empty workouts (programId null) are extras: they do not change the suggestion.
 *  - Programme week (1..weeks) is calendar-based from the programme start date, because the
 *    calibration week and deload week are defined on the calendar.
 */

type S = Pick<WorkoutSession, "id" | "programId" | "programDayId" | "programDayOrder" | "status" | "dateKey" | "startedAt" | "endedAt" | "updatedAt" | "deletedAt">;

export const sortedDays = (p: Pick<Program, "days">) => [...p.days].sort((a, b) => a.order - b.order);

const finished = (s: S) => s.status === "completed" || s.status === "abandoned";
const stamp = (s: S) => s.endedAt ?? s.startedAt ?? s.updatedAt;

/** Programme sessions that count for the rotation, newest first. */
export function rotationSessions(program: Pick<Program, "id">, sessions: S[]): S[] {
  return sessions
    .filter((s) => !s.deletedAt && s.programId === program.id && s.programDayOrder !== null && finished(s))
    .sort((a, b) => (stamp(a) < stamp(b) ? 1 : stamp(a) > stamp(b) ? -1 : 0));
}

function indexOfOrder(days: ProgramDay[], order: number | null) {
  return days.findIndex((d) => d.order === order);
}

export interface RotationState {
  /** The day to do next (today, unless today is already done). */
  next: ProgramDay | null;
  /** True when a programme session was already finished today: `next` is for tomorrow. */
  doneToday: boolean;
  /** Today's finished programme session, if any. */
  todaySession: S | null;
  /** The live (in progress / paused / interrupted) session, if any. */
  live: S | null;
  week: number | null;
  isCalibration: boolean;
  isDeload: boolean;
  /** Before the programme start date. */
  notStarted: boolean;
  /** After the last programme week. */
  finishedBlock: boolean;
  /** Rotation strip: every day with its state in the current cycle. */
  strip: { day: ProgramDay; state: "done" | "next" | "upcoming"; dateKey: DateKey | null }[];
}

export function nextDayIndex(days: ProgramDay[], lastOrder: number | null): number {
  if (days.length === 0) return -1;
  if (lastOrder === null) return 0;
  const i = indexOfOrder(days, lastOrder);
  return i < 0 ? 0 : (i + 1) % days.length;
}

export function rotationState(program: Program, sessions: S[], today: DateKey): RotationState {
  const days = sortedDays(program);
  const done = rotationSessions(program, sessions);
  const last = done[0] ?? null;
  const ni = nextDayIndex(days, last ? last.programDayOrder : null);
  const todaySession = done.find((s) => s.dateKey === today) ?? null;
  const live = sessions.find((s) => !s.deletedAt && (s.status === "in_progress" || s.status === "paused" || s.status === "interrupted")) ?? null;
  const week = programWeek(program.startDate, today);

  // Current cycle: walk back from the newest session while rotation positions strictly decrease.
  const doneInCycle = new Map<number, DateKey>();
  if (ni !== 0 && last) {
    let prev = Infinity;
    for (const s of done) {
      const i = indexOfOrder(days, s.programDayOrder);
      if (i < 0 || i >= prev || i >= ni) break;
      doneInCycle.set(i, s.dateKey);
      prev = i;
    }
  }

  return {
    next: ni >= 0 ? days[ni] : null,
    doneToday: !!todaySession,
    todaySession,
    live,
    week,
    isCalibration: week !== null && program.calibrationWeeks.includes(week),
    isDeload: week !== null && week === program.deloadWeek,
    notStarted: week === null,
    finishedBlock: week !== null && week > program.weeks,
    strip: days.map((day, i) => ({
      day,
      state: i < ni ? "done" : i === ni ? "next" : "upcoming",
      dateKey: doneInCycle.get(i) ?? null,
    })),
  };
}

/** Week flags for an arbitrary date (used when starting a session). */
export function weekFlags(program: Pick<Program, "startDate" | "calibrationWeeks" | "deloadWeek">, date: DateKey) {
  const week = programWeek(program.startDate, date);
  return {
    week,
    isCalibration: week !== null && program.calibrationWeeks.includes(week),
    isDeload: week !== null && week === program.deloadWeek,
  };
}

/** Is a day a leg day (used for the cardio warning)? */
export function isLegDay(day: Pick<ProgramDay, "name" | "focus" | "kind"> | null | undefined): boolean {
  if (!day || day.kind !== "lift") return false;
  return /leg|quad|hamstring|glute|squat/i.test(`${day.name} ${day.focus}`);
}
