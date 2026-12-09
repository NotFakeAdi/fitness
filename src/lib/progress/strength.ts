import { weekStart } from "../time";
import { e1rm } from "../units";
import type { DateKey, Exercise, LoadType, Muscle, WorkoutSession, WorkoutSet, WorkoutStatus } from "../types";
import { groupBy } from "./stats";
import type { DateRange } from "./range";
import { inRange } from "./range";

/** The six main lifts of the user's programme, shown by default. */
export const MAIN_LIFTS = ["incline-db-press", "barbell-row", "back-squat", "smith-ohp", "lat-pulldown", "barbell-rdl"] as const;

/** Statuses counted as a finished workout by default. */
export const COMPLETE_STATUSES: WorkoutStatus[] = ["completed"];
/** Extra statuses included when the user opts in to incomplete sessions. */
export const INCOMPLETE_STATUSES: WorkoutStatus[] = ["abandoned", "interrupted", "in_progress", "paused"];

export interface PerformedSet {
  setId: string;
  sessionId: string;
  exerciseId: string;
  dateKey: DateKey;
  completedAt: string;
  kind: WorkoutSet["kind"];
  weight: number | null;
  reps: number;
  rir: number | null;
  e1rm: number | null;
}

type SessionLike = Pick<WorkoutSession, "id" | "dateKey" | "status"> & { deletedAt?: string | null };
type SetLike = Pick<WorkoutSet, "id" | "sessionId" | "exerciseId" | "kind" | "weight" | "reps" | "rir" | "completedAt" | "order"> & { deletedAt?: string | null };

/** Session ids that count, given the "include incomplete" toggle. */
export function countedSessions(sessions: readonly SessionLike[], includeIncomplete = false): Map<string, SessionLike> {
  const ok = new Set<WorkoutStatus>(includeIncomplete ? [...COMPLETE_STATUSES, ...INCOMPLETE_STATUSES] : COMPLETE_STATUSES);
  const m = new Map<string, SessionLike>();
  for (const s of sessions) if (!s.deletedAt && ok.has(s.status)) m.set(s.id, s);
  return m;
}

/**
 * Completed sets (completedAt set, reps entered) in counted sessions, oldest first.
 * Warm-ups are excluded unless `includeWarmups`. e1RM is only computed for
 * normal external loads (not assisted / bodyweight).
 */
export function performedSets(
  sets: readonly SetLike[],
  sessions: readonly SessionLike[],
  opts: { exerciseId?: string; includeIncomplete?: boolean; includeWarmups?: boolean; loadType?: LoadType } = {},
): PerformedSet[] {
  const counted = countedSessions(sessions, opts.includeIncomplete);
  const out: PerformedSet[] = [];
  for (const s of sets) {
    if (s.deletedAt || !s.completedAt) continue;
    if (opts.exerciseId && s.exerciseId !== opts.exerciseId) continue;
    if (!opts.includeWarmups && s.kind === "warmup") continue;
    if (s.reps === null || s.reps === undefined || s.reps <= 0) continue;
    const session = counted.get(s.sessionId);
    if (!session) continue;
    const weighted = opts.loadType !== "assisted" && opts.loadType !== "bodyweight";
    out.push({
      setId: s.id,
      sessionId: s.sessionId,
      exerciseId: s.exerciseId,
      dateKey: session.dateKey,
      completedAt: s.completedAt,
      kind: s.kind,
      weight: s.weight,
      reps: s.reps,
      rir: s.rir,
      e1rm: weighted && s.weight ? e1rm(s.weight, s.reps) : null,
    });
  }
  return out.sort((a, b) => (a.dateKey === b.dateKey ? (a.completedAt < b.completedAt ? -1 : 1) : a.dateKey < b.dateKey ? -1 : 1));
}

export interface SessionPerformance {
  sessionId: string;
  dateKey: DateKey;
  /** Heaviest set (lightest assistance for assisted lifts; most reps for bodyweight). */
  topSet: { weight: number | null; reps: number } | null;
  bestE1rm: number | null;
  /** Sum of weight x reps over working sets; null when loads are not external weight. */
  volumeKg: number | null;
  sets: number;
  reps: number;
}

/** Is `a` a better "top set" than `b` for this load type? */
function better(a: { weight: number | null; reps: number }, b: { weight: number | null; reps: number }, loadType: LoadType = "weight") {
  const aw = a.weight ?? 0, bw = b.weight ?? 0;
  if (loadType === "bodyweight") return a.reps > b.reps || (a.reps === b.reps && aw > bw);
  if (loadType === "assisted") return aw < bw || (aw === bw && a.reps > b.reps);
  return aw > bw || (aw === bw && a.reps > b.reps);
}

export function sessionHistory(performed: readonly PerformedSet[], loadType: LoadType = "weight"): SessionPerformance[] {
  const by = groupBy(performed, (p) => p.sessionId);
  const out: SessionPerformance[] = [];
  for (const [sessionId, xs] of by) {
    let top: { weight: number | null; reps: number } | null = null;
    let best: number | null = null;
    let vol = 0;
    let volKnown = false;
    let reps = 0;
    for (const x of xs) {
      if (!top || better(x, top, loadType)) top = { weight: x.weight, reps: x.reps };
      if (x.e1rm !== null && (best === null || x.e1rm > best)) best = x.e1rm;
      if (loadType !== "assisted" && x.weight !== null) { vol += x.weight * x.reps; volKnown = true; }
      reps += x.reps;
    }
    out.push({ sessionId, dateKey: xs[0].dateKey, topSet: top, bestE1rm: best, volumeKg: volKnown ? vol : null, sets: xs.length, reps });
  }
  return out.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));
}

export interface PrRecord {
  weight: number | null;
  reps: number;
  e1rm: number | null;
  dateKey: DateKey;
  sessionId: string;
}

export interface PersonalRecords {
  heaviest: PrRecord | null;
  bestE1rm: PrRecord | null;
  /** Best reps achieved at each distinct load, heaviest load first. */
  bestRepsAtWeight: PrRecord[];
  bestVolumeSession: { sessionId: string; dateKey: DateKey; volumeKg: number } | null;
}

const rec = (p: PerformedSet): PrRecord => ({ weight: p.weight, reps: p.reps, e1rm: p.e1rm, dateKey: p.dateKey, sessionId: p.sessionId });

/** All-time (or in-range, if the caller pre-filters) records for one exercise. Earliest achievement wins ties. */
export function personalRecords(performed: readonly PerformedSet[], loadType: LoadType = "weight"): PersonalRecords {
  let heaviest: PerformedSet | null = null;
  let bestE: PerformedSet | null = null;
  const atWeight = new Map<string, PerformedSet>();
  for (const p of performed) {
    if (!heaviest || better(p, heaviest, loadType)) heaviest = p;
    if (p.e1rm !== null && (!bestE || p.e1rm > (bestE.e1rm ?? 0))) bestE = p;
    const key = String(p.weight ?? "bw");
    const cur = atWeight.get(key);
    if (!cur || p.reps > cur.reps) atWeight.set(key, p);
  }
  const bestRepsAtWeight = [...atWeight.values()]
    .map(rec)
    .sort((a, b) => (loadType === "assisted" ? (a.weight ?? 0) - (b.weight ?? 0) : (b.weight ?? 0) - (a.weight ?? 0)));
  const hist = sessionHistory(performed, loadType);
  let bestVol: SessionPerformance | null = null;
  for (const h of hist) if (h.volumeKg !== null && (!bestVol || h.volumeKg > (bestVol.volumeKg ?? 0))) bestVol = h;
  return {
    heaviest: heaviest ? rec(heaviest) : null,
    bestE1rm: bestE ? rec(bestE) : null,
    bestRepsAtWeight,
    bestVolumeSession: bestVol ? { sessionId: bestVol.sessionId, dateKey: bestVol.dateKey, volumeKg: bestVol.volumeKg! } : null,
  };
}

export interface PrEvent {
  kind: "heaviest" | "e1rm" | "reps";
  set: PrRecord;
  previous: PrRecord | null;
}

/**
 * Walk the sets chronologically and report each time a record was beaten.
 * The very first set is not reported as a PR (there was nothing to beat).
 */
export function detectPrs(performed: readonly PerformedSet[], loadType: LoadType = "weight"): PrEvent[] {
  const events: PrEvent[] = [];
  let heaviest: PerformedSet | null = null;
  let bestE: PerformedSet | null = null;
  const atWeight = new Map<string, PerformedSet>();
  for (const p of performed) {
    if (heaviest && better(p, heaviest, loadType) && (p.weight ?? 0) !== (heaviest.weight ?? 0)) {
      events.push({ kind: "heaviest", set: rec(p), previous: rec(heaviest) });
    }
    if (!heaviest || better(p, heaviest, loadType)) heaviest = p;
    if (p.e1rm !== null) {
      if (bestE && p.e1rm > (bestE.e1rm ?? 0)) events.push({ kind: "e1rm", set: rec(p), previous: rec(bestE) });
      if (!bestE || p.e1rm > (bestE.e1rm ?? 0)) bestE = p;
    }
    const key = String(p.weight ?? "bw");
    const cur = atWeight.get(key);
    if (cur && p.reps > cur.reps) events.push({ kind: "reps", set: rec(p), previous: rec(cur) });
    if (!cur || p.reps > cur.reps) atWeight.set(key, p);
  }
  return events;
}

export interface PeriodComparison {
  current: number | null;
  previous: number | null;
  change: number | null;
  changePct: number | null;
}

/** Best value of `metric` in each period, and the change. */
export function comparePeriods<T extends { dateKey: DateKey }>(
  rows: readonly T[],
  current: DateRange,
  previous: DateRange,
  metric: (r: T) => number | null,
  pick: "max" | "min" | "last" = "max",
): PeriodComparison {
  const agg = (r: DateRange) => {
    const vals = rows.filter((x) => inRange(x.dateKey, r)).map(metric).filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    if (pick === "last") return vals[vals.length - 1];
    return pick === "max" ? Math.max(...vals) : Math.min(...vals);
  };
  const c = agg(current), p = agg(previous);
  const change = c !== null && p !== null ? c - p : null;
  return { current: c, previous: p, change, changePct: change !== null && p ? (change / p) * 100 : null };
}

/** First and last session values of a metric inside a range (for "start vs end of period"). */
export function firstLast<T extends { dateKey: DateKey }>(rows: readonly T[], r: DateRange, metric: (x: T) => number | null) {
  const xs = rows.filter((x) => inRange(x.dateKey, r)).map((x) => ({ dateKey: x.dateKey, v: metric(x) })).filter((x): x is { dateKey: DateKey; v: number } => x.v !== null);
  if (xs.length === 0) return null;
  const first = xs[0], last = xs[xs.length - 1];
  return { first, last, change: last.v - first.v, changePct: first.v ? ((last.v - first.v) / first.v) * 100 : null, sessions: xs.length };
}

export interface WeeklyVolume {
  weekStart: DateKey;
  volumeKg: number;
  sets: number;
  sessions: number;
}

/**
 * Weekly training volume over all exercises: weight x reps of completed,
 * non-warm-up sets with an external load. Assisted loads are excluded from
 * tonnage (assistance is not lifted weight) but still count as sets.
 */
export function weeklyVolume(performed: readonly PerformedSet[], loadTypes: ReadonlyMap<string, LoadType> = new Map()): WeeklyVolume[] {
  const by = groupBy(performed, (p) => weekStart(p.dateKey));
  return [...by.entries()]
    .map(([ws, xs]) => ({
      weekStart: ws,
      volumeKg: xs.reduce((s, x) => (loadTypes.get(x.exerciseId) === "assisted" || x.weight === null ? s : s + x.weight * x.reps), 0),
      sets: xs.length,
      sessions: new Set(xs.map((x) => x.sessionId)).size,
    }))
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

/** Hard sets per primary muscle per week (each primary muscle of the exercise gets +1 per set). */
export function weeklyMuscleSets(
  performed: readonly PerformedSet[],
  exercises: ReadonlyMap<string, Pick<Exercise, "primaryMuscles">>,
): { weekStart: DateKey; counts: Partial<Record<Muscle, number>>; unmapped: number }[] {
  const by = groupBy(performed, (p) => weekStart(p.dateKey));
  return [...by.entries()]
    .map(([ws, xs]) => {
      const counts: Partial<Record<Muscle, number>> = {};
      let unmapped = 0;
      for (const x of xs) {
        const muscles = exercises.get(x.exerciseId)?.primaryMuscles ?? [];
        if (muscles.length === 0) unmapped++;
        for (const m of muscles) counts[m] = (counts[m] ?? 0) + 1;
      }
      return { weekStart: ws, counts, unmapped };
    })
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}
