import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SessionMetrics } from "../../types";
import type { HealthPushResult } from "../contract";
import { bridgeExternalId, cardioTypeForActivity, hkActivityType, isStrengthActivity, prettyActivity, strengthName } from "./activity";
import { addDaysKey, dateKeyIn, parseHealthDate, parseQuantity, round, type Quantity } from "./parse";
import { sleepMinutesByDay } from "./sleep";
import {
  BRIDGE_DEVICE_ID, HEALTH_NOTE, idsOf, isFromHealthNote,
  type BridgeStore, type CardioLite, type HealthDailyRow, type Row, type SessionLite,
} from "./store";

/**
 * Health -> Dusk. Applies what the "Health → Dusk" Shortcut sends (HealthPushPayload).
 *
 * - Daily metrics -> health_daily, one row per day (id "hd-YYYY-MM-DD"), merged into what is
 *   there (a new non-null value wins, nulls never erase). Totals (steps, active kcal, walking
 *   km, flights): the largest value sent for the day (re-sending a growing total is safe).
 *   Resting HR and HRV: mean of the day's samples. VO2 max and body fat: the latest sample.
 * - Sleep: asleep segments merged (no double counting) and summed per wake date -> sleepMin.
 * - Weight -> bodyweights, latest reading per day, note "Apple Health". A day that already has
 *   a weight logged in Dusk (or a Health weight the user deleted) is left alone.
 * - Workouts (same rules as the Health export importer): an id already known is skipped;
 *   strength types merge heart rate / kcal into an overlapping Dusk session, otherwise become a
 *   completed session with no exercises; other types become cardio unless they overlap a cardio
 *   entry already there. Workouts whose source is Dusk / Shortcuts are Dusk's own echoes.
 * Rows are written exactly like client-created ones (uuid ids, rev 1, device_id "health-bridge").
 */

// ---------------------------------------------------------------- schema

const dateLike = z.union([z.string().max(64), z.number()]);
const valueLike = z.union([z.number(), z.string().max(64)]);
const sample = z.object({ date: dateLike, value: valueLike });
const sleepSeg = z.object({ start: dateLike, end: dateLike, stage: z.string().max(64).optional().nullable() });
const workout = z.object({
  activity: z.string().min(1).max(100),
  start: dateLike,
  end: dateLike,
  kcal: valueLike.optional().nullable(),
  distanceKm: valueLike.optional().nullable(),
  avgHr: valueLike.optional().nullable(),
  source: z.string().max(100).optional().nullable(),
});

const MAX_SAMPLES = 5000;
const list = z.array(z.unknown()).max(MAX_SAMPLES).optional().nullable();

/** Top level is strict about shape (arrays, sizes); single bad entries are skipped, not fatal. */
export const pushSchema = z.object({
  timeZone: z.string().max(64).optional().nullable(),
  steps: list, activeKcal: list, walkingKm: list, flights: list,
  restingHr: list, hrvMs: list, vo2max: list, weightKg: list, bodyFatPct: list,
  sleep: list, workouts: list,
});
export type PushInput = z.infer<typeof pushSchema>;

// ---------------------------------------------------------------- daily metrics

type DailyField = "steps" | "activeKcal" | "walkingKm" | "flights" | "restingHr" | "hrvMs" | "vo2max" | "bodyFatPct";

const FIELDS: Record<DailyField, { col: keyof HealthDailyRow; q: Quantity; min: number; max: number; dp: number; agg: "max" | "mean" | "latest" }> = {
  steps: { col: "steps", q: "count", min: 0, max: 200_000, dp: 0, agg: "max" },
  activeKcal: { col: "active_kcal", q: "kcal", min: 0, max: 20_000, dp: 0, agg: "max" },
  walkingKm: { col: "walking_km", q: "km", min: 0, max: 500, dp: 2, agg: "max" },
  flights: { col: "flights", q: "count", min: 0, max: 2_000, dp: 0, agg: "max" },
  restingHr: { col: "resting_hr", q: "bpm", min: 20, max: 250, dp: 0, agg: "mean" },
  hrvMs: { col: "hrv_ms", q: "ms", min: 1, max: 500, dp: 1, agg: "mean" },
  vo2max: { col: "vo2max", q: "vo2", min: 5, max: 100, dp: 1, agg: "latest" },
  bodyFatPct: { col: "body_fat_pct", q: "pct", min: 2, max: 80, dp: 1, agg: "latest" },
};

export type DailyValues = Map<string, Partial<Record<keyof HealthDailyRow, number>>>;

export interface ParsedPush {
  daily: DailyValues;
  weights: Map<string, { ms: number; kg: number }>;
  workouts: ParsedWorkout[];
  skipped: number;
}

export interface ParsedWorkout {
  activity: string;
  startMs: number;
  endMs: number;
  kcal: number | null;
  distanceKm: number | null;
  avgHr: number | null;
  source: string | null;
}

/** Shortcuts logging Dusk's own items shows up in Health with these sources. */
export const isDuskEcho = (source: string | null | undefined) => /^(dusk|shortcuts)\b/i.test((source ?? "").trim());

/** Parse and validate everything; no I/O. */
export function parsePush(input: PushInput, tz: string): ParsedPush {
  let skipped = 0;
  const daily: DailyValues = new Map();
  const setDaily = (key: string, col: keyof HealthDailyRow, v: number) => {
    const row = daily.get(key) ?? {};
    row[col] = v;
    daily.set(key, row);
  };

  for (const field of Object.keys(FIELDS) as DailyField[]) {
    const spec = FIELDS[field];
    const perDay = new Map<string, { sum: number; n: number; max: number; latestMs: number; latest: number }>();
    for (const raw of input[field] ?? []) {
      const p = sample.safeParse(raw);
      const d = p.success ? parseHealthDate(p.data.date, tz) : null;
      const v = p.success ? parseQuantity(p.data.value, spec.q) : null;
      if (!d || v === null || v < spec.min || v > spec.max) { skipped++; continue; }
      const acc = perDay.get(d.dateKey) ?? { sum: 0, n: 0, max: -Infinity, latestMs: -Infinity, latest: v };
      acc.sum += v;
      acc.n++;
      acc.max = Math.max(acc.max, v);
      if (d.ms >= acc.latestMs) { acc.latestMs = d.ms; acc.latest = v; }
      perDay.set(d.dateKey, acc);
    }
    for (const [key, a] of perDay) {
      const v = spec.agg === "max" ? a.max : spec.agg === "mean" ? a.sum / a.n : a.latest;
      setDaily(key, spec.col, round(v, spec.dp));
    }
  }

  const segments = [];
  for (const raw of input.sleep ?? []) {
    const p = sleepSeg.safeParse(raw);
    const a = p.success ? parseHealthDate(p.data.start, tz) : null;
    const b = p.success ? parseHealthDate(p.data.end, tz) : null;
    if (!p.success || !a || !b || a.dateOnly || b.dateOnly || b.ms <= a.ms) { skipped++; continue; }
    segments.push({ startMs: a.ms, endMs: b.ms, stage: p.data.stage ?? undefined });
  }
  for (const [key, min] of sleepMinutesByDay(segments, tz)) if (min > 0) setDaily(key, "sleep_min", Math.min(min, 24 * 60));

  const weights = new Map<string, { ms: number; kg: number }>();
  for (const raw of input.weightKg ?? []) {
    const p = sample.safeParse(raw);
    const d = p.success ? parseHealthDate(p.data.date, tz) : null;
    const kg = p.success ? parseQuantity(p.data.value, "kg") : null;
    if (!d || kg === null || kg < 20 || kg > 400) { skipped++; continue; }
    const cur = weights.get(d.dateKey);
    if (!cur || d.ms >= cur.ms) weights.set(d.dateKey, { ms: d.ms, kg: round(kg, 2) });
  }

  const workouts: ParsedWorkout[] = [];
  for (const raw of input.workouts ?? []) {
    const p = workout.safeParse(raw);
    const a = p.success ? parseHealthDate(p.data.start, tz) : null;
    const b = p.success ? parseHealthDate(p.data.end, tz) : null;
    if (!p.success || !a || !b || a.dateOnly || b.dateOnly || b.ms <= a.ms || b.ms - a.ms > 24 * 3_600_000) { skipped++; continue; }
    const num = (v: unknown, q: Quantity, max: number) => {
      const n = v == null ? null : parseQuantity(v, q);
      return n === null || n < 0 || n > max ? null : n;
    };
    workouts.push({
      activity: p.data.activity.trim(),
      startMs: a.ms,
      endMs: b.ms,
      kcal: num(p.data.kcal, "kcal", 10_000),
      distanceKm: num(p.data.distanceKm, "km", 1_000),
      avgHr: num(p.data.avgHr, "bpm", 250),
      source: p.data.source?.trim() || null,
    });
  }

  return { daily, weights, workouts, skipped };
}

/** New values win; nulls never erase. Returns the merged row or null when nothing changed. */
export function mergeDaily(
  userId: string, key: string, values: Partial<Record<keyof HealthDailyRow, number>>, prev: HealthDailyRow | undefined, nowIso: string,
): HealthDailyRow | null {
  const base: HealthDailyRow = prev ? { ...prev } : {
    user_id: userId, id: `hd-${key}`, created_at: nowIso, updated_at: nowIso, deleted_at: null, rev: 0, device_id: BRIDGE_DEVICE_ID,
    date_key: key, steps: null, active_kcal: null, walking_km: null, flights: null, resting_hr: null, hrv_ms: null,
    vo2max: null, body_fat_pct: null, sleep_min: null, source: HEALTH_NOTE,
  };
  let changed = !prev || !!prev.deleted_at;
  for (const [col, v] of Object.entries(values) as [keyof HealthDailyRow, number][]) {
    if (v == null) continue;
    if (base[col] == null || Number(base[col]) !== v) changed = true;
    (base as unknown as Record<string, unknown>)[col] = v;
  }
  if (!changed) return null;
  return {
    ...base,
    user_id: userId,
    date_key: key,
    deleted_at: null,
    updated_at: nowIso,
    rev: Number(base.rev ?? 0) + 1,
    device_id: BRIDGE_DEVICE_ID,
    source: HEALTH_NOTE,
  };
}

// ---------------------------------------------------------------- workouts

const overlapFraction = (a0: number, a1: number, b0: number, b1: number) => {
  const shorter = Math.min(a1 - a0, b1 - b0);
  if (shorter <= 0) return 0;
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / shorter;
};
/** Same workout? >= 50 % overlap of the shorter one, or starts within 15 minutes (as the importer). */
export const sameWindow = (a0: number, a1: number, b0: number, b1: number) =>
  overlapFraction(a0, a1, b0, b1) >= 0.5 || Math.abs(a0 - b0) <= 15 * 60_000;

export function sessionWindow(s: Pick<SessionLite, "started_at" | "ended_at" | "active_ms">): [number, number] | null {
  if (!s.started_at) return null;
  const a = Date.parse(s.started_at);
  const b = s.ended_at ? Date.parse(s.ended_at) : a + Math.max(Number(s.active_ms) || 0, 0);
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}
export function cardioWindow(c: Pick<CardioLite, "started_at" | "created_at" | "duration_min">): [number, number] | null {
  const dur = Number(c.duration_min) * 60_000;
  const a = c.started_at ? Date.parse(c.started_at) : Date.parse(c.created_at) - dur;
  return Number.isFinite(a) ? [a, a + Math.max(dur, 0)] : null;
}

export interface WorkoutPlan {
  newSessions: Row[];
  newCardio: Row[];
  merges: { id: string; prevRev: number; metrics: SessionMetrics }[];
  skipped: number;
}

/** Decide what each pushed workout becomes. Pure: existing rows in, rows to write out. */
export function planWorkouts(
  userId: string, ws: ParsedWorkout[], sessions: SessionLite[], cardio: CardioLite[], tz: string, nowIso: string,
): WorkoutPlan {
  const plan: WorkoutPlan = { newSessions: [], newCardio: [], merges: [], skipped: 0 };
  // Deleted rows still count as known so a push never resurrects them.
  const known = new Set<string>();
  for (const r of [...sessions, ...cardio]) for (const id of idsOf(r.metrics)) known.add(id);
  const liveSessions = sessions.filter((s) => !s.deleted_at);
  const liveCardio = cardio.filter((c) => !c.deleted_at);
  const claimed = new Set<string>();
  const createdCardio: [number, number][] = [];

  for (const w of [...ws].sort((a, b) => a.startMs - b.startMs)) {
    if (isDuskEcho(w.source)) { plan.skipped++; continue; }
    const extId = bridgeExternalId(w.activity, w.startMs);
    if (known.has(extId)) { plan.skipped++; continue; }
    known.add(extId);

    const durationMin = (w.endMs - w.startMs) / 60_000;
    const dateKey = dateKeyIn(w.startMs, tz);
    const startedAt = new Date(w.startMs).toISOString();
    const endedAt = new Date(w.endMs).toISOString();
    const metrics: SessionMetrics = { source: "apple_health", externalId: extId, importedAt: nowIso, activityType: hkActivityType(w.activity) };
    if (w.source) metrics.sourceApp = w.source.slice(0, 100);
    if (w.avgHr != null) metrics.avgHr = Math.round(w.avgHr);
    if (w.kcal != null) metrics.activeKcal = Math.round(w.kcal);
    if (w.distanceKm != null) metrics.distanceKm = round(w.distanceKm, 2);

    if (isStrengthActivity(w.activity)) {
      const target = liveSessions.find((s) => {
        if (claimed.has(s.id)) return false;
        const win = sessionWindow(s);
        if (!win) return false;
        const [a, b] = win;
        if (b <= a && Math.abs(a - w.startMs) > 15 * 60_000) return false; // e.g. rest-day markers
        return sameWindow(a, b, w.startMs, w.endMs);
      });
      if (target) {
        claimed.add(target.id);
        const prev = target.metrics ?? {};
        // Already a Health workout (export import or an earlier push): same recording.
        if (prev.source === "apple_health" && prev.externalId) { plan.skipped++; continue; }
        const merged: SessionMetrics = { ...prev };
        for (const f of ["avgHr", "activeKcal", "distanceKm", "activityType"] as const) {
          if (metrics[f] !== undefined) (merged as Record<string, unknown>)[f] = metrics[f];
        }
        merged.externalIds = [...new Set([...(prev.externalIds ?? []), extId])];
        // As the importer: the session is now also in Health, so it is not sent there again.
        if (prev.source !== "hevy") {
          merged.source = "apple_health";
          if (metrics.sourceApp) merged.sourceApp = metrics.sourceApp;
        }
        merged.importedAt = nowIso;
        plan.merges.push({ id: target.id, prevRev: Number(target.rev), metrics: merged });
        continue;
      }
      plan.newSessions.push({
        user_id: userId, id: randomUUID(), created_at: nowIso, updated_at: nowIso, deleted_at: null, rev: 1,
        device_id: BRIDGE_DEVICE_ID,
        program_id: null, program_day_id: null, program_day_order: null,
        name: strengthName(w.activity), date_key: dateKey, program_week: null,
        is_calibration: false, is_deload: false, status: "completed",
        started_at: startedAt, ended_at: endedAt,
        active_ms: Math.round(durationMin * 60_000), paused_ms: 0, interrupted_ms: 0,
        segment_started_at: null, last_seen_at: endedAt, current_exercise_id: null, rest_timer: null,
        notes: "", safety_ack: false, stopped_for_safety: false,
        metrics,
      });
      continue;
    }

    const overlapsCardio =
      liveCardio.some((c) => {
        const win = cardioWindow(c);
        return !!win && sameWindow(win[0], win[1], w.startMs, w.endMs);
      }) || createdCardio.some(([a, b]) => sameWindow(a, b, w.startMs, w.endMs));
    if (overlapsCardio) { plan.skipped++; continue; }

    const type = cardioTypeForActivity(w.activity);
    const dur = round(durationMin, 1);
    const distanceKm = metrics.distanceKm ?? null;
    createdCardio.push([w.startMs, w.endMs]);
    plan.newCardio.push({
      user_id: userId, id: randomUUID(), created_at: nowIso, updated_at: nowIso, deleted_at: null, rev: 1,
      device_id: BRIDGE_DEVICE_ID,
      date_key: dateKey, started_at: startedAt, session_id: null, type, duration_min: dur,
      distance_km: distanceKm, incline_pct: null, resistance: null,
      speed_kmh: distanceKm != null && dur > 0 ? round(distanceKm / (dur / 60), 1) : null,
      avg_hr: metrics.avgHr ?? null,
      notes: type === "other" ? prettyActivity(w.activity) : "",
      metrics,
    });
  }
  return plan;
}

// ---------------------------------------------------------------- apply

export interface PushContext {
  userId: string;
  tz: string;
  nowIso: string;
}

export async function applyPush(store: BridgeStore, ctx: PushContext, input: PushInput): Promise<HealthPushResult> {
  const { userId, tz, nowIso } = ctx;
  const parsed = parsePush(input, tz);
  let skipped = parsed.skipped;

  // Daily rows.
  const keys = [...parsed.daily.keys()].sort();
  let days = 0;
  if (keys.length) {
    const existing = new Map((await store.healthDailyByIds(userId, keys.map((k) => `hd-${k}`))).map((r) => [r.id, r]));
    const rows: HealthDailyRow[] = [];
    for (const k of keys) {
      const row = mergeDaily(userId, k, parsed.daily.get(k)!, existing.get(`hd-${k}`), nowIso);
      if (row) rows.push(row);
    }
    if (rows.length) await store.upsertHealthDaily(rows);
    days = rows.length;
  }

  // Bodyweights.
  let bodyweights = 0;
  const wKeys = [...parsed.weights.keys()].sort();
  if (wKeys.length) {
    const existing = await store.bodyweightsOn(userId, wKeys);
    const rows: Row[] = [];
    for (const k of wKeys) {
      const w = parsed.weights.get(k)!;
      const sameDay = existing.filter((b) => b.date_key.slice(0, 10) === k);
      const fromHealth = sameDay.filter((b) => isFromHealthNote(b.note));
      // Logged in Dusk, or a Health weight the user deleted: leave the day alone.
      if (sameDay.some((b) => !b.deleted_at && !isFromHealthNote(b.note)) || fromHealth.some((b) => b.deleted_at)) { skipped++; continue; }
      const prev = fromHealth.find((b) => !b.deleted_at);
      const measuredAt = new Date(w.ms).toISOString();
      if (prev) {
        if (Number(prev.weight_kg) === w.kg || Date.parse(prev.measured_at) > w.ms) continue;
        rows.push({
          user_id: userId, id: prev.id, created_at: prev.created_at, updated_at: nowIso, deleted_at: null, rev: Number(prev.rev) + 1,
          device_id: BRIDGE_DEVICE_ID, date_key: k, measured_at: measuredAt, weight_kg: w.kg, note: prev.note || HEALTH_NOTE,
        });
      } else {
        rows.push({
          user_id: userId, id: randomUUID(), created_at: nowIso, updated_at: nowIso, deleted_at: null, rev: 1,
          device_id: BRIDGE_DEVICE_ID, date_key: k, measured_at: measuredAt, weight_kg: w.kg, note: HEALTH_NOTE,
        });
      }
    }
    if (rows.length) await store.upsertBodyweights(rows);
    bodyweights = rows.length;
  }

  // Workouts.
  let workouts = 0;
  if (parsed.workouts.length) {
    let from = dateKeyIn(Math.min(...parsed.workouts.map((w) => w.startMs)), tz);
    let to = dateKeyIn(Math.max(...parsed.workouts.map((w) => w.endMs)), tz);
    from = addDaysKey(from, -1);
    to = addDaysKey(to, 1);
    const [sessions, cardio] = await Promise.all([store.sessionsBetween(userId, from, to), store.cardioBetween(userId, from, to)]);
    const plan = planWorkouts(userId, parsed.workouts, sessions, cardio, tz, nowIso);
    skipped += plan.skipped;
    if (plan.newSessions.length) await store.insertSessions(plan.newSessions);
    if (plan.newCardio.length) await store.insertCardio(plan.newCardio);
    let merged = 0;
    for (const m of plan.merges) {
      if (await store.updateSessionMetrics(userId, m.id, m.prevRev, m.metrics, nowIso)) merged++;
      else skipped++;
    }
    workouts = plan.newSessions.length + plan.newCardio.length + merged;
  }

  await store.markPushed(userId);
  return { ok: true, days, bodyweights, workouts, skipped };
}
