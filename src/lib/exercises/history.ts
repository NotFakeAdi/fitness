import { e1rm } from "../units";
import type { DateKey, ID, LoadType, Program, WorkoutSession, WorkoutSet } from "../types";

/**
 * Personal performance history for one exercise, computed only from the
 * user's own logged sets. Nothing is estimated except e1RM (Epley, 1–12 reps).
 */

export interface HistorySet {
  weight: number | null;
  reps: number;
  e1rm: number | null;
  kind: WorkoutSet["kind"];
  completedAt: string;
}

export interface HistorySession {
  sessionId: ID;
  dateKey: DateKey;
  name: string;
  /** The best working set of the session (see bestOf). */
  top: HistorySet;
  /** Highest e1RM of any working set in the session. */
  bestE1rm: number | null;
  workingSets: number;
  /** Sum of weight × reps over working sets with a weight. */
  volume: number;
  sets: HistorySet[];
}

export interface ExerciseHistory {
  sessions: HistorySession[]; // newest first
  best: (HistorySet & { dateKey: DateKey; sessionId: ID }) | null;
  bestE1rm: (HistorySet & { dateKey: DateKey; sessionId: ID }) | null;
  totalSets: number;
}

/** Ordering of "better" sets per load type. Positive => a is better. */
export function compareSets(a: Pick<HistorySet, "weight" | "reps">, b: Pick<HistorySet, "weight" | "reps">, loadType: LoadType): number {
  const aw = a.weight ?? 0;
  const bw = b.weight ?? 0;
  if (loadType === "assisted") {
    // Less assistance is harder. Unknown assistance ranks last.
    const aa = a.weight ?? Number.POSITIVE_INFINITY;
    const ba = b.weight ?? Number.POSITIVE_INFINITY;
    if (aa !== ba) return ba - aa;
    return a.reps - b.reps;
  }
  if (loadType === "bodyweight") {
    if (aw !== bw) return aw - bw;
    return a.reps - b.reps;
  }
  if (aw !== bw) return aw - bw;
  return a.reps - b.reps;
}

const bestOf = (sets: HistorySet[], loadType: LoadType) =>
  sets.reduce((best, s) => (compareSets(s, best, loadType) > 0 ? s : best), sets[0]);

const isCompleted = (s: WorkoutSet) => !s.deletedAt && !!s.completedAt && s.reps !== null && s.reps > 0;

export function buildExerciseHistory(
  exerciseId: ID,
  sets: WorkoutSet[],
  sessions: WorkoutSession[],
  loadType: LoadType,
): ExerciseHistory {
  const sessionById = new Map(sessions.filter((s) => !s.deletedAt).map((s) => [s.id, s]));
  const grouped = new Map<ID, HistorySet[]>();
  let totalSets = 0;

  for (const s of sets) {
    if (s.exerciseId !== exerciseId || !isCompleted(s) || !sessionById.has(s.sessionId)) continue;
    const reps = s.reps as number;
    const hs: HistorySet = {
      weight: s.weight,
      reps,
      e1rm: loadType === "assisted" || s.weight === null ? null : e1rm(s.weight, reps),
      kind: s.kind,
      completedAt: s.completedAt as string,
    };
    const arr = grouped.get(s.sessionId) ?? [];
    arr.push(hs);
    grouped.set(s.sessionId, arr);
    if (s.kind !== "warmup") totalSets += 1;
  }

  const out: HistorySession[] = [];
  for (const [sessionId, all] of grouped) {
    const working = all.filter((s) => s.kind !== "warmup");
    if (working.length === 0) continue;
    const sess = sessionById.get(sessionId)!;
    const e1rms = working.map((s) => s.e1rm).filter((v): v is number => v !== null);
    all.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    out.push({
      sessionId,
      dateKey: sess.dateKey,
      name: sess.name,
      top: bestOf(working, loadType),
      bestE1rm: e1rms.length ? Math.max(...e1rms) : null,
      workingSets: working.length,
      volume: working.reduce((v, s) => v + (s.weight !== null ? s.weight * s.reps : 0), 0),
      sets: all,
    });
  }
  out.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.top.completedAt.localeCompare(a.top.completedAt));

  let best: ExerciseHistory["best"] = null;
  let bestE: ExerciseHistory["bestE1rm"] = null;
  for (const sess of out) {
    if (!best || compareSets(sess.top, best, loadType) > 0) best = { ...sess.top, dateKey: sess.dateKey, sessionId: sess.sessionId };
    for (const s of sess.sets) {
      if (s.kind === "warmup" || s.e1rm === null) continue;
      if (!bestE || s.e1rm > (bestE.e1rm ?? 0)) bestE = { ...s, dateKey: sess.dateKey, sessionId: sess.sessionId };
    }
  }

  return { sessions: out, best, bestE1rm: bestE, totalSets };
}

export interface ProgrammeUsage {
  programId: ID;
  programName: string;
  active: boolean;
  dayId: ID;
  dayName: string;
  dayOrder: number;
  focus: string;
  role: "main" | "accessory";
  sets: number;
  repMin: number | null;
  repMax: number | null;
  backoffSets: number | null;
  targetRir: number | null;
  perSide: boolean;
  notes: string;
}

export function programmeUsage(exerciseId: ID, programs: Program[]): ProgrammeUsage[] {
  const out: ProgrammeUsage[] = [];
  for (const p of programs) {
    if (p.deletedAt) continue;
    for (const d of p.days) {
      for (const pe of d.exercises) {
        if (pe.exerciseId !== exerciseId) continue;
        out.push({
          programId: p.id, programName: p.name, active: p.active,
          dayId: d.id, dayName: d.name, dayOrder: d.order, focus: d.focus,
          role: pe.role, sets: pe.sets, repMin: pe.repMin, repMax: pe.repMax,
          backoffSets: pe.backoffSets, targetRir: pe.targetRir, perSide: pe.perSide, notes: pe.notes,
        });
      }
    }
  }
  return out.sort((a, b) => Number(b.active) - Number(a.active) || a.dayOrder - b.dayOrder);
}

/** IDs of every exercise in the active, non-deleted programmes. */
export function programmeExerciseIds(programs: Program[]): Set<ID> {
  const ids = new Set<ID>();
  for (const p of programs) {
    if (p.deletedAt || !p.active) continue;
    for (const d of p.days) for (const pe of d.exercises) ids.add(pe.exerciseId);
  }
  return ids;
}
