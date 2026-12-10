/**
 * Friend overview: pure aggregation of the rows a viewer is allowed to read.
 * No I/O here (see api.ts for the queries), so every rule is unit-testable.
 */
import { addDays, weekStart } from "../time";
import { e1rm, round } from "../units";
import { volumeOf } from "../training/stats";
import { nutrientsFor, sumNutrientList } from "../food/totals";
import type { DateKey, FoodSnapshot, FoodUnit, LoadType, Nutrients } from "../types";
import { seesHistory, seesLive } from "./scopes";
import type {
  FriendOverview, LiveSession, NutritionDay, OverviewExercise, PrEntry, RecentSession, ShareScopes,
  SharedBodyweightRow, SharedExerciseRow, SharedFoodEntryRow, SharedSessionExerciseRow, SharedSessionRow, SharedSetRow,
  WeekCount,
} from "./types";

/** A live session with no heartbeat synced for this long is treated as not live (app closed / offline). */
export const LIVE_STALE_MS = 3 * 60 * 60 * 1000;
export const RECENT_LIMIT = 10;
export const PR_LIMIT = 8;
export const CONSISTENCY_WEEKS = 8;
export const NUTRITION_DAYS = 7;
/** Window of completed sessions / sets loaded for history, PRs and consistency. */
export const HISTORY_DAYS = 84;

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

export type ExerciseInfo = Map<string, { name: string; loadType: LoadType }>;

export function exerciseInfo(rows: readonly SharedExerciseRow[]): ExerciseInfo {
  return new Map(rows.map((r) => [r.id, { name: r.name, loadType: r.load_type }]));
}

const nameOf = (info: ExerciseInfo, id: string) => info.get(id)?.name ?? "Exercise";

// ---------------------------------------------------------------- live

/** The most recently seen in-progress / paused session that is not stale, or null. */
export function pickLiveSession(rows: readonly SharedSessionRow[], now: number): SharedSessionRow | null {
  let best: SharedSessionRow | null = null;
  let bestSeen = -Infinity;
  for (const r of rows) {
    if (r.status !== "in_progress" && r.status !== "paused") continue;
    const seen = Math.max(ms(r.last_seen_at) || 0, ms(r.updated_at) || 0, ms(r.segment_started_at) || 0);
    if (!seen || now - seen > LIVE_STALE_MS) continue;
    if (seen > bestSeen) {
      best = r;
      bestSeen = seen;
    }
  }
  return best;
}

/** Active time at `now` (same rule as training/clock activeElapsed). */
export function liveActiveMs(s: Pick<SharedSessionRow, "status" | "active_ms" | "segment_started_at">, now: number): number {
  const base = Number(s.active_ms) || 0;
  if (s.status === "in_progress" && s.segment_started_at) {
    const seg = ms(s.segment_started_at);
    if (!Number.isNaN(seg)) return base + Math.max(0, now - seg);
  }
  return base;
}

export function buildLive(
  session: SharedSessionRow,
  sessionExercises: readonly SharedSessionExerciseRow[],
  sets: readonly SharedSetRow[],
  info: ExerciseInfo,
  now: number,
): LiveSession {
  const wes = sessionExercises.filter((we) => we.session_id === session.id).sort((a, b) => a.sort_order - b.sort_order);
  const mine = sets.filter((s) => s.session_id === session.id);
  const working = (weId: string) => mine.filter((s) => s.workout_exercise_id === weId && s.kind !== "warmup");

  let current = wes.find((we) => we.id === session.current_exercise_id) ?? null;
  // No explicit current exercise: the first one with unfinished working sets.
  if (!current) current = wes.find((we) => working(we.id).some((s) => !s.completed_at)) ?? null;

  let setNumber: number | null = null;
  let setTotal: number | null = null;
  if (current) {
    const ws = working(current.id);
    if (ws.length) {
      const done = ws.filter((s) => s.completed_at).length;
      setTotal = ws.length;
      setNumber = Math.min(done + 1, ws.length);
    }
  }

  return {
    sessionId: session.id,
    name: session.name,
    status: session.status === "paused" ? "paused" : "in_progress",
    startedAt: session.started_at,
    activeMs: liveActiveMs(session, now),
    exerciseName: current ? nameOf(info, current.exercise_id) : null,
    setNumber,
    setTotal,
  };
}

// ---------------------------------------------------------------- history

const isWorkDone = (s: SharedSetRow) => !!s.completed_at && s.kind !== "warmup" && s.reps !== null && s.reps > 0;

/** Weighted lifts only (assisted / bodyweight never produce an e1RM PR). */
const weighted = (lt: LoadType | undefined) => lt === undefined || lt === "weight" || lt === "plates";

export function sessionDuration(s: Pick<SharedSessionRow, "active_ms" | "started_at" | "ended_at">): number {
  const active = Number(s.active_ms) || 0;
  if (active > 0) return active;
  const a = ms(s.started_at);
  const b = ms(s.ended_at);
  return !Number.isNaN(a) && !Number.isNaN(b) && b > a ? b - a : 0;
}

/** Group a session's sets into exercises, in programme order when session_exercises are known. */
export function groupExercises(
  sessionId: string,
  sets: readonly SharedSetRow[],
  sessionExercises: readonly SharedSessionExerciseRow[],
  info: ExerciseInfo,
): OverviewExercise[] {
  const order = new Map(sessionExercises.filter((we) => we.session_id === sessionId).map((we) => [we.id, we.sort_order]));
  const groups = new Map<string, SharedSetRow[]>();
  for (const s of sets) {
    if (s.session_id !== sessionId) continue;
    const g = groups.get(s.workout_exercise_id);
    if (g) g.push(s);
    else groups.set(s.workout_exercise_id, [s]);
  }
  return [...groups.entries()]
    .sort(([a, sa], [b, sb]) => (order.get(a) ?? 1e6 + sa[0].sort_order) - (order.get(b) ?? 1e6 + sb[0].sort_order))
    .map(([, list]) => {
      const sorted = [...list].sort((x, y) => x.sort_order - y.sort_order);
      return {
        exerciseId: sorted[0].exercise_id,
        name: nameOf(info, sorted[0].exercise_id),
        sets: sorted.map((s) => ({ weight: s.weight, reps: s.reps, kind: s.kind, done: !!s.completed_at })),
      };
    });
}

export function buildRecent(
  sessions: readonly SharedSessionRow[],
  sets: readonly SharedSetRow[],
  sessionExercises: readonly SharedSessionExerciseRow[],
  info: ExerciseInfo,
  limit = RECENT_LIMIT,
): RecentSession[] {
  const completed = sessions
    .filter((s) => s.status === "completed")
    .sort((a, b) => b.date_key.localeCompare(a.date_key) || (ms(b.ended_at) || 0) - (ms(a.ended_at) || 0))
    .slice(0, limit);

  const bySession = new Map<string, SharedSetRow[]>();
  for (const s of sets) {
    const g = bySession.get(s.session_id);
    if (g) g.push(s);
    else bySession.set(s.session_id, [s]);
  }

  return completed.map((s) => {
    const list = bySession.get(s.id) ?? [];
    const work = list.filter(isWorkDone);
    const volume = volumeOf(
      work.map((x) => ({ kind: x.kind, weight: x.weight, reps: x.reps, completedAt: x.completed_at, exerciseId: x.exercise_id })),
      (x) => info.get(x.exerciseId)?.loadType,
    );

    const best = new Map<string, { weight: number; reps: number; score: number }>();
    for (const x of work) {
      if (x.weight === null || x.weight <= 0 || x.reps === null) continue;
      if (!weighted(info.get(x.exercise_id)?.loadType)) continue;
      const score = e1rm(x.weight, x.reps) ?? x.weight;
      const cur = best.get(x.exercise_id);
      if (!cur || score > cur.score) best.set(x.exercise_id, { weight: x.weight, reps: x.reps, score });
    }
    const topSets = [...best.entries()]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 3)
      .map(([id, v]) => ({ name: nameOf(info, id), weight: v.weight, reps: v.reps }));

    return {
      id: s.id,
      name: s.name,
      dateKey: s.date_key,
      durationMs: sessionDuration(s),
      volumeKg: volume,
      workingSets: work.length,
      topSets,
      exercises: groupExercises(s.id, list, sessionExercises, info),
    };
  });
}

/** Best estimated 1RM per weighted exercise across the loaded sets, highest first. */
export function buildPrs(
  sets: readonly SharedSetRow[],
  info: ExerciseInfo,
  dateOfSession: ReadonlyMap<string, DateKey>,
  limit = PR_LIMIT,
): PrEntry[] {
  const best = new Map<string, PrEntry>();
  for (const s of sets) {
    if (!isWorkDone(s) || s.weight === null || s.weight <= 0 || s.reps === null) continue;
    if (!weighted(info.get(s.exercise_id)?.loadType)) continue;
    const est = e1rm(s.weight, s.reps);
    if (est === null) continue;
    const cur = best.get(s.exercise_id);
    if (!cur || est > cur.e1rm) {
      best.set(s.exercise_id, {
        exerciseId: s.exercise_id,
        name: nameOf(info, s.exercise_id),
        e1rm: round(est, 1),
        weight: s.weight,
        reps: s.reps,
        dateKey: dateOfSession.get(s.session_id) ?? null,
      });
    }
  }
  return [...best.values()].sort((a, b) => b.e1rm - a.e1rm || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Completed sessions per Monday-based week, oldest first, ending with the current week. */
export function buildWeeks(sessions: readonly Pick<SharedSessionRow, "status" | "date_key">[], todayKey: DateKey, weeks = CONSISTENCY_WEEKS): WeekCount[] {
  const thisWeek = weekStart(todayKey);
  const out: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ weekStart: addDays(thisWeek, -7 * i), sessions: 0 });
  const idx = new Map(out.map((w, i) => [w.weekStart, i]));
  for (const s of sessions) {
    if (s.status !== "completed") continue;
    const i = idx.get(weekStart(s.date_key));
    if (i !== undefined) out[i].sessions++;
  }
  return out;
}

// ---------------------------------------------------------------- body & food

/** One point per day (the latest weigh-in of the day), oldest first. */
export function buildBodyweight(rows: readonly SharedBodyweightRow[]): { dateKey: DateKey; weightKg: number }[] {
  const byDay = new Map<DateKey, SharedBodyweightRow>();
  for (const r of rows) {
    if (!(r.weight_kg > 0)) continue;
    const cur = byDay.get(r.date_key);
    if (!cur || (ms(r.measured_at) || 0) > (ms(cur.measured_at) || 0)) byDay.set(r.date_key, r);
  }
  return [...byDay.values()]
    .sort((a, b) => a.date_key.localeCompare(b.date_key))
    .map((r) => ({ dateKey: r.date_key, weightKg: r.weight_kg }));
}

function isSnapshot(v: unknown): v is FoodSnapshot {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<FoodSnapshot>;
  return typeof s.servingQty === "number" && typeof s.servingUnit === "string" && !!s.nutrients && typeof s.nutrients === "object";
}

/** Daily totals for the last `days` days ending today (oldest first). Unknown values stay null. */
export function buildNutrition(rows: readonly SharedFoodEntryRow[], todayKey: DateKey, days = NUTRITION_DAYS): NutritionDay[] {
  const keys: DateKey[] = [];
  for (let i = days - 1; i >= 0; i--) keys.push(addDays(todayKey, -i));
  const perDay = new Map<DateKey, Nutrients[]>(keys.map((k) => [k, []]));
  for (const r of rows) {
    const list = perDay.get(r.date_key);
    if (!list || !isSnapshot(r.snapshot)) continue;
    const n = nutrientsFor({ ...r.snapshot, nutrients: { ...r.snapshot.nutrients, micros: r.snapshot.nutrients.micros ?? {} } }, Number(r.quantity), r.unit as FoodUnit);
    if (n) list.push(n);
  }
  return keys.map((k) => {
    const list = perDay.get(k) ?? [];
    const { totals } = sumNutrientList(list);
    return { dateKey: k, calories: totals.calories, protein: totals.protein, carbs: totals.carbs, fat: totals.fat, entries: list.length };
  });
}

// ---------------------------------------------------------------- all together

export interface OverviewInput {
  scopes: ShareScopes;
  now: number;
  todayKey: DateKey;
  liveSessions: readonly SharedSessionRow[];
  sessions: readonly SharedSessionRow[];
  sessionExercises: readonly SharedSessionExerciseRow[];
  sets: readonly SharedSetRow[];
  exercises: readonly SharedExerciseRow[];
  bodyweights: readonly SharedBodyweightRow[] | null;
  foodEntries: readonly SharedFoodEntryRow[] | null;
}

export function buildOverview(input: OverviewInput): FriendOverview {
  const { scopes, now, todayKey } = input;
  const info = exerciseInfo(input.exercises);

  const liveRow = seesLive(scopes) ? pickLiveSession(input.liveSessions, now) : null;
  const live = liveRow ? buildLive(liveRow, input.sessionExercises, input.sets, info, now) : null;

  const history = seesHistory(scopes);
  const completed = history ? input.sessions.filter((s) => s.status === "completed") : [];
  const last = [...completed].sort((a, b) => b.date_key.localeCompare(a.date_key) || (ms(b.ended_at) || 0) - (ms(a.ended_at) || 0))[0] ?? null;
  const dateOfSession = new Map(completed.map((s) => [s.id, s.date_key]));
  const historySets = history ? input.sets.filter((s) => dateOfSession.has(s.session_id)) : [];

  return {
    scopes,
    live,
    lastTrainedAt: last ? (last.ended_at ?? last.started_at) : null,
    lastTrainedDateKey: last?.date_key ?? null,
    recent: history ? buildRecent(completed, historySets, input.sessionExercises, info) : [],
    prs: history ? buildPrs(historySets, info, dateOfSession) : [],
    weeks: history ? buildWeeks(completed, todayKey) : [],
    bodyweight: scopes.body && input.bodyweights ? buildBodyweight(input.bodyweights) : null,
    nutrition: scopes.nutrition && input.foodEntries ? buildNutrition(input.foodEntries, todayKey) : null,
  };
}
