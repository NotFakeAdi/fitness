"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useReducedMotion } from "motion/react";
import { getDb } from "@/lib/db";
import { useSettings } from "@/lib/settings";
import type {
  BodyweightEntry, CardioEntry, CheckIn, Exercise, FoodEntry, MeasurementEntry, Program, ProgressPhoto,
  WorkoutSession, WorkoutSet,
} from "@/lib/types";
import type { DateRange } from "@/lib/progress/range";

const alive = <T extends { deletedAt: string | null }>(xs: T[]) => xs.filter((x) => !x.deletedAt);
const byDate = <T extends { dateKey: string }>(a: T, b: T) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0);

export function useBodyweights(): BodyweightEntry[] | undefined {
  return useLiveQuery(async () => alive(await getDb().bodyweights.toArray()).sort((a, b) => byDate(a, b) || (a.measuredAt < b.measuredAt ? -1 : 1)), []);
}
export function useMeasurements(): MeasurementEntry[] | undefined {
  return useLiveQuery(async () => alive(await getDb().measurements.toArray()).sort((a, b) => byDate(a, b) || (a.measuredAt < b.measuredAt ? -1 : 1)), []);
}
export function useCardio(): CardioEntry[] | undefined {
  return useLiveQuery(async () => alive(await getDb().cardio.toArray()).sort((a, b) => byDate(a, b) || ((a.startedAt ?? a.createdAt) < (b.startedAt ?? b.createdAt) ? -1 : 1)), []);
}
export function useCheckins(): CheckIn[] | undefined {
  return useLiveQuery(async () => alive(await getDb().checkins.toArray()).sort(byDate), []);
}
export function useSessions(): WorkoutSession[] | undefined {
  return useLiveQuery(async () => alive(await getDb().sessions.toArray()).sort(byDate), []);
}
export function useSets(): WorkoutSet[] | undefined {
  return useLiveQuery(async () => alive(await getDb().sets.toArray()), []);
}
export function useExercises(): Map<string, Exercise> | undefined {
  return useLiveQuery(async () => new Map(alive(await getDb().exercises.toArray()).map((e) => [e.id, e])), []);
}
export function useFoodEntries(range?: DateRange | null): FoodEntry[] | undefined {
  const s = range?.start, e = range?.end;
  return useLiveQuery(async () => {
    const t = getDb().foodEntries;
    const rows = s && e ? await t.where("dateKey").between(s, e, true, true).toArray() : await t.toArray();
    return alive(rows);
  }, [s, e]);
}
/** Photo rows (blobs included; Dexie hands back Blob references, not copies of the bytes). */
export function usePhotos(): ProgressPhoto[] | undefined {
  return useLiveQuery(async () => alive(await getDb().photos.toArray()).sort((a, b) => byDate(a, b) || (a.createdAt < b.createdAt ? -1 : 1)), []);
}
export function useActiveProgram(): Program | null | undefined {
  return useLiveQuery(async () => (await getDb().programs.toArray()).find((p) => p.active && !p.deletedAt) ?? null, []);
}

/** Chart animation on/off from the app's motion setting (recharts animates in JS, so CSS rules don't reach it). */
export function useChartAnimation(): boolean {
  const s = useSettings();
  const os = useReducedMotion();
  const pref = s?.appearance.reducedMotion ?? "system";
  if (pref === "reduce") return false;
  if (pref === "full") return true;
  return !os;
}
