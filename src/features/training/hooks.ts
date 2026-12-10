"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, todayKey } from "@/lib/time";
import { fmtNum, kgTo } from "@/lib/units";
import type { Exercise, LoadType, Program, WeightUnit, WorkoutSession } from "@/lib/types";
import { heartbeat, HEARTBEAT_MS, isLive, reconcileOnOpen } from "@/lib/training/clock";
import { checkEarlyDeload, type FatigueReport } from "@/lib/training/fatigue";
import { exerciseHistory, prettyExerciseName } from "@/lib/training/ops";
import { rotationState, type RotationState } from "@/lib/training/rotation";
import { flushAll } from "./persist";

export { useWakeLock, useWakeLockSupported } from "./wake-lock";

const db = () => getDb();

/** The live (in progress / paused / interrupted) session. undefined = loading, null = none. */
export function useLiveSession(): WorkoutSession | null | undefined {
  return useLiveQuery(async () => {
    const rows = (await db().sessions.where("status").anyOf("in_progress", "paused", "interrupted").toArray()).filter(repo.alive);
    rows.sort((a, b) => ((a.startedAt ?? "") < (b.startedAt ?? "") ? 1 : -1));
    return rows[0] ?? null;
  }, []);
}

/** The active programme. undefined = loading, null = none. */
export function useActiveProgram(): Program | null | undefined {
  return useLiveQuery(async () => {
    // Only an active programme counts (new installs start with none; choosing a split switches the
    // others off). The profile and progress views read it the same way.
    const all = (await db().programs.toArray()).filter((p) => !p.deletedAt);
    return all.find((p) => p.active) ?? null;
  }, []);
}

/** All non-deleted sessions. */
export function useSessions(): WorkoutSession[] | undefined {
  return useLiveQuery(async () => (await db().sessions.toArray()).filter(repo.alive), []);
}

export function useExerciseMap(): Map<string, Exercise> {
  const list = useLiveQuery(() => db().exercises.toArray(), []);
  return React.useMemo(() => new Map((list ?? []).filter(repo.alive).map((e) => [e.id, e])), [list]);
}

export function exName(map: Map<string, Exercise>, id: string) {
  return map.get(id)?.name ?? prettyExerciseName(id);
}

export function useTz() {
  return useSettings()?.timezone ?? DEFAULT_TZ;
}

/** Today's date key in the user's timezone; re-checks every minute (midnight rollover). */
export function useTodayKey() {
  const tz = useTz();
  useNow(60_000); // re-render every minute so midnight rolls over
  return todayKey(tz);
}

export function useUnit(): WeightUnit {
  return useSettings()?.weightUnit ?? "kg";
}

/** A clock that ticks every `ms` while `enabled`. */
export function useNow(ms = 1000, enabled = true): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!enabled) return;
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms, enabled]);
  return now;
}

export function useRotation(): { program: Program | null | undefined; rotation: RotationState | null; today: string } {
  const program = useActiveProgram();
  const sessions = useSessions();
  const today = useTodayKey();
  const rotation = React.useMemo(() => (program && sessions ? rotationState(program, sessions, today) : null), [program, sessions, today]);
  return { program, rotation, today };
}

export function usePendingRecommendations() {
  return useLiveQuery(async () => (await db().recommendations.where("status").equals("pending").toArray()).filter(repo.alive).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), []);
}

/** Early-deload report from real data (main lifts of the active programme, check-ins, weigh-ins). */
export function useFatigueReport(): FatigueReport | undefined {
  const program = useActiveProgram();
  const today = useTodayKey();
  const exMap = useExerciseMap();
  return useLiveQuery(async () => {
    // No programme (blank start): still check check-ins and weigh-ins, just without main lifts.
    if (program === undefined) return undefined;
    const mains = (program?.days ?? []).flatMap((d) => d.exercises.filter((e) => e.role === "main"));
    const ids = [...new Set(mains.map((m) => m.exerciseId))];
    const mainLifts = await Promise.all(ids.map(async (id) => ({ exerciseId: id, name: exName(exMap, id), history: await exerciseHistory(id) })));
    const checkins = (await db().checkins.toArray()).filter(repo.alive).map((c) => ({ dateKey: c.dateKey, energy: c.energy, sleepQuality: c.sleepQuality }));
    const bodyweights = (await db().bodyweights.toArray()).filter(repo.alive).map((b) => ({ dateKey: b.dateKey, weightKg: b.weightKg }));
    return checkEarlyDeload({ today, mainLifts, checkins, bodyweights });
  }, [program, today, exMap]);
}

// ------------------------------------------------------------------ session lifecycle

/**
 * Keeps a live session's clock honest while this component is mounted:
 *  - on mount and whenever the page becomes visible: reconcile (detects interruptions),
 *  - every 10 s while visible: heartbeat (banks active time, stamps lastSeenAt),
 *  - on hide / pagehide: flush pending input writes + heartbeat.
 */
export function useSessionLifecycle(sessionId: string | null | undefined) {
  React.useEffect(() => {
    if (!sessionId) return;
    const write = async (fn: (s: WorkoutSession) => Partial<WorkoutSession>) => {
      const s = await db().sessions.get(sessionId);
      if (!s || s.deletedAt || !isLive(s)) return;
      const patch = fn(s);
      if (Object.keys(patch).length) await repo.update("sessions", sessionId, patch);
    };
    const reconcile = () => write((s) => reconcileOnOpen(s, Date.now()));
    const beat = () => write((s) => heartbeat(s, Date.now()));

    void reconcile();
    const iv = setInterval(() => {
      if (document.visibilityState === "visible") void beat();
    }, HEARTBEAT_MS);
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        void flushAll();
        void beat();
      } else void reconcile();
    };
    const onHide = () => {
      void flushAll();
      void beat();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      void flushAll();
    };
  }, [sessionId]);
}

// ------------------------------------------------------------------ formatting

/** "plates" for Smith, "assist" for assisted, "" otherwise. */
export function loadSuffix(loadType: LoadType | undefined) {
  return loadType === "plates" ? "plates" : loadType === "assisted" ? "assist" : "";
}

export function fmtLoad(kg: number | null | undefined, unit: WeightUnit, loadType?: LoadType) {
  if (kg === null || kg === undefined) return "–";
  const sfx = loadSuffix(loadType);
  return `${fmtNum(kgTo(kg, unit), 2)} ${unit}${sfx ? ` ${sfx}` : ""}`;
}

export function fmtRange(min: number | null, max: number | null) {
  if (min === null && max === null) return "–";
  if (min === null || max === null || min === max) return String(min ?? max);
  return `${min}–${max}`;
}

export function fmtVolume(kg: number, unit: WeightUnit) {
  const v = kgTo(kg, unit);
  return v >= 10000 ? `${fmtNum(v / 1000, 1)}k` : fmtNum(v, 0);
}
