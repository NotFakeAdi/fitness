import type { CardioEntry } from "../../types";
import type { HealthPullItem, HealthPullResponse } from "../contract";
import { estimateActiveKcal, SHORTCUT_CARDIO, SHORTCUT_STRENGTH } from "./activity";
import { aggregateNutrition, type NutritionItem } from "./nutrition";
import { addDaysKey, dateKeyIn, isoWithOffset, round, tsMicros } from "./parse";
import {
  cameFromHealth, isFromHealthNote,
  type BodyweightLite, type BridgeStore, type CardioLite, type PendingPull, type SessionLite,
} from "./store";

/**
 * Dusk -> Health. Builds what the "Dusk → Health" Shortcut should log.
 *
 * Rows (sessions, cardio, bodyweights) are read by server_updated_at > cursor, in order.
 * Sent: completed, not deleted sessions and cardio that did not come from Health or Hevy, and
 * bodyweights not written from Health (note "Apple Health"). Nothing dated before the token's
 * backfill date. Each item is sent once: ids confirmed by /ack are in health_sent and never
 * sent again, even when the record is edited later (Shortcuts cannot edit a Health sample).
 *
 * Nutrition is per finished day (today is never sent: the day's meals are not final), one
 * item per meal slot, for days after health_tokens.nutrition_through, at most 31 days per pull.
 *
 * Cursor: the raw server_updated_at (microseconds kept) of the last row examined. At most
 * MAX_ITEMS items per pull (+ any sharing the cut-off timestamp); call again until count is 0.
 */

export const MAX_ITEMS = 200;
export const ROWS_PER_TABLE = 500;
export const NUTRITION_DAYS_PER_PULL = 31;

export interface PullContext {
  userId: string;
  /** health_tokens.pull_cursor as Postgres returned it. */
  cursor: string;
  /** health_tokens.backfill_from. */
  backfillFrom: string;
  /** health_tokens.nutrition_through ("YYYY-MM-DD") or null. */
  nutritionThrough: string | null;
  tz: string;
  nowMs: number;
}

export interface PullResult {
  response: HealthPullResponse;
  pending: PendingPull;
}

type Workout = Extract<HealthPullItem, { kind: "workout" }>;
type Bodyweight = Extract<HealthPullItem, { kind: "bodyweight" }>;

interface Event {
  ts: number;
  raw: string;
  /** Built lazily (workouts may need the latest bodyweight). null = examined, nothing to send. */
  make: ((bw: number | null) => HealthPullItem | null) | null;
  id: string | null;
  needsBodyweight: boolean;
}

const CARDIO_NAMES: Record<CardioEntry["type"], string> = {
  walk: "Walk", "incline walk": "Incline walk", run: "Run", bike: "Bike", elliptical: "Elliptical",
  "stair master": "Stair master", intervals: "Intervals", other: "Cardio",
};

export function sessionItem(s: SessionLite, tz: string, bodyweightKg: number | null): Workout | null {
  if (!s.started_at) return null;
  const startMs = Date.parse(s.started_at);
  if (!Number.isFinite(startMs)) return null;
  const endedMs = s.ended_at ? Date.parse(s.ended_at) : NaN;
  const activeMin = Number(s.active_ms ?? 0) / 60_000;
  const wallMin = Number.isFinite(endedMs) ? (endedMs - startMs) / 60_000 : 0;
  const durationMin = activeMin > 0 ? activeMin : wallMin;
  if (!(durationMin > 0) || durationMin > 24 * 60) return null;
  const endMs = Number.isFinite(endedMs) && endedMs > startMs ? endedMs : startMs + durationMin * 60_000;
  const m = s.metrics ?? {};
  return {
    kind: "workout",
    id: `session:${s.id}`,
    activity: SHORTCUT_STRENGTH,
    start: isoWithOffset(startMs, tz),
    end: isoWithOffset(endMs, tz),
    durationMin: round(durationMin, 1),
    kcal: m.activeKcal != null ? round(m.activeKcal) : estimateActiveKcal("strength", durationMin, bodyweightKg),
    distanceKm: m.distanceKm != null ? round(m.distanceKm, 2) : null,
    name: s.name || "Workout",
  };
}

export function cardioItem(c: CardioLite, tz: string, bodyweightKg: number | null): Workout | null {
  const durationMin = Number(c.duration_min);
  if (!(durationMin > 0) || durationMin > 24 * 60) return null;
  const type = (c.type in SHORTCUT_CARDIO ? c.type : "other") as CardioEntry["type"];
  // No start time logged: it was entered when done, so it ended when the row was created.
  let startMs = c.started_at ? Date.parse(c.started_at) : Date.parse(c.created_at) - durationMin * 60_000;
  if (!Number.isFinite(startMs)) startMs = Date.parse(`${c.date_key.slice(0, 10)}T12:00:00Z`);
  const endMs = startMs + durationMin * 60_000;
  const m = c.metrics ?? {};
  const distance = c.distance_km ?? m.distanceKm ?? null;
  return {
    kind: "workout",
    id: `cardio:${c.id}`,
    activity: SHORTCUT_CARDIO[type],
    start: isoWithOffset(startMs, tz),
    end: isoWithOffset(endMs, tz),
    durationMin: round(durationMin, 1),
    kcal: m.activeKcal != null ? round(m.activeKcal) : estimateActiveKcal(type, durationMin, bodyweightKg),
    distanceKm: distance != null ? round(Number(distance), 2) : null,
    name: type === "other" && c.notes.trim() ? c.notes.trim().slice(0, 60) : CARDIO_NAMES[type],
  };
}

export function bodyweightItem(b: BodyweightLite, tz: string): Bodyweight | null {
  const ms = Date.parse(b.measured_at);
  const kg = Number(b.weight_kg);
  if (!Number.isFinite(ms) || !(kg > 0)) return null;
  return { kind: "bodyweight", id: `bw:${b.id}`, date: isoWithOffset(ms, tz), kg: round(kg, 2) };
}

/** Should this session be sent to Health at all (ignoring health_sent)? */
export const sessionEligible = (s: SessionLite, fromKey: string) =>
  !s.deleted_at && s.status === "completed" && !!s.started_at && !cameFromHealth(s.metrics) && s.date_key.slice(0, 10) >= fromKey;
export const cardioEligible = (c: CardioLite, fromKey: string) =>
  !c.deleted_at && !cameFromHealth(c.metrics) && c.date_key.slice(0, 10) >= fromKey;
export const bodyweightEligible = (b: BodyweightLite, fromKey: string) =>
  !b.deleted_at && !isFromHealthNote(b.note) && b.date_key.slice(0, 10) >= fromKey;

export async function buildPull(store: BridgeStore, ctx: PullContext): Promise<PullResult> {
  const { userId, tz } = ctx;
  const fromKey = dateKeyIn(Date.parse(ctx.backfillFrom), tz);

  const [sessions, cardio, bodyweights] = await Promise.all([
    store.changedSessions(userId, ctx.cursor, ROWS_PER_TABLE),
    store.changedCardio(userId, ctx.cursor, ROWS_PER_TABLE),
    store.changedBodyweights(userId, ctx.cursor, ROWS_PER_TABLE),
  ]);

  // A table that filled its page may have more rows after its last one: nothing past the
  // earliest such "last row" is known to be complete, so stop there.
  let horizon = Infinity;
  for (const rows of [sessions, cardio, bodyweights] as { server_updated_at: string }[][]) {
    if (rows.length >= ROWS_PER_TABLE) horizon = Math.min(horizon, tsMicros(rows[rows.length - 1].server_updated_at));
  }

  const events: Event[] = [];
  const push = (raw: string, id: string | null, make: Event["make"], needsBodyweight = false) => {
    const ts = tsMicros(raw);
    if (ts <= horizon) events.push({ ts, raw, id, make, needsBodyweight });
  };
  for (const s of sessions) {
    const ok = sessionEligible(s, fromKey);
    push(s.server_updated_at, ok ? `session:${s.id}` : null, ok ? (bw) => sessionItem(s, tz, bw) : null, ok && s.metrics?.activeKcal == null);
  }
  for (const c of cardio) {
    const ok = cardioEligible(c, fromKey);
    push(c.server_updated_at, ok ? `cardio:${c.id}` : null, ok ? (bw) => cardioItem(c, tz, bw) : null, ok && c.metrics?.activeKcal == null);
  }
  for (const b of bodyweights) {
    const ok = bodyweightEligible(b, fromKey);
    push(b.server_updated_at, ok ? `bw:${b.id}` : null, ok ? () => bodyweightItem(b, tz) : null);
  }
  events.sort((a, b) => a.ts - b.ts);

  const candidateIds = events.flatMap((e) => (e.id ? [e.id] : []));
  const sent = candidateIds.length ? await store.sentIds(userId, candidateIds) : new Set<string>();
  const bw = events.some((e) => e.id && e.needsBodyweight && !sent.has(e.id)) ? await store.latestBodyweightKg(userId) : null;

  const items: HealthPullItem[] = [];
  let cursor = ctx.cursor;
  let lastTs = -Infinity;
  for (const e of events) {
    if (items.length >= MAX_ITEMS && e.ts > lastTs) break;
    cursor = e.raw;
    lastTs = e.ts;
    if (!e.id || !e.make || sent.has(e.id)) continue;
    const item = e.make(bw);
    if (item) items.push(item);
  }

  // Nutrition: finished days only, after nutrition_through, within the backfill window.
  let nutritionThrough: string | null = null;
  const room = MAX_ITEMS - items.length;
  const yesterday = addDaysKey(dateKeyIn(ctx.nowMs, tz), -1);
  let start = ctx.nutritionThrough ? addDaysKey(ctx.nutritionThrough.slice(0, 10), 1) : fromKey;
  if (start < fromKey) start = fromKey;
  if (room > 0 && start <= yesterday) {
    let end = addDaysKey(start, NUTRITION_DAYS_PER_PULL - 1);
    if (end > yesterday) end = yesterday;
    const entries = await store.foodEntriesBetween(userId, start, end);
    const all = aggregateNutrition(entries, (ms) => isoWithOffset(ms, tz));
    const sentNut = all.length ? await store.sentIds(userId, all.map((n) => n.id)) : new Set<string>();
    const byDay = new Map<string, NutritionItem[]>();
    for (const n of all) {
      if (sentNut.has(n.id)) continue;
      const day = n.id.slice(4, 14);
      byDay.set(day, [...(byDay.get(day) ?? []), n]);
    }
    let used = 0;
    nutritionThrough = end;
    for (let day = start; day <= end; day = addDaysKey(day, 1)) {
      const list = byDay.get(day) ?? [];
      if (used + list.length > room) {
        nutritionThrough = day === start ? null : addDaysKey(day, -1);
        break;
      }
      items.push(...list);
      used += list.length;
    }
  }

  const workouts = items.filter((i): i is Workout => i.kind === "workout");
  const bws = items.filter((i): i is Bodyweight => i.kind === "bodyweight");
  const nutrition = items.filter((i): i is NutritionItem => i.kind === "nutrition");
  return {
    response: { items, workouts, bodyweights: bws, nutrition, cursor, count: items.length },
    pending: { cursor, ids: items.map((i) => i.id), nutritionThrough },
  };
}

/**
 * JSON sent to the Shortcut: null kcal / distanceKm / fiberG keys are left out (Shortcuts'
 * "Log Workout" and "Log Health Sample" fail on empty values; a missing key is skipped with an If).
 */
export function toWire(r: HealthPullResponse): Record<string, unknown> {
  const strip = (i: HealthPullItem) => {
    const o: Record<string, unknown> = { ...i };
    for (const k of ["kcal", "distanceKm", "fiberG"]) if (o[k] === null) delete o[k];
    return o;
  };
  return {
    items: r.items.map(strip),
    workouts: r.workouts.map(strip),
    bodyweights: r.bodyweights.map(strip),
    nutrition: r.nutrition.map(strip),
    cursor: r.cursor,
    count: r.count,
  };
}
