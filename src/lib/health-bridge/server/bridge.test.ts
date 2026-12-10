import { describe, expect, it } from "vitest";
import type { SessionMetrics } from "../../types";
import { buildPull, MAX_ITEMS, toWire } from "./pull";
import { applyPush, mergeDaily, parsePush, planWorkouts } from "./push";
import type { BodyweightLite, BridgeStore, CardioLite, HealthDailyRow, PendingPull, Row, SessionLite } from "./store";
import type { FoodEntryLite } from "./nutrition";
import { tsMicros } from "./parse";

const IST = "Asia/Kolkata";
const U = "user-1";
const NOW = "2026-12-11T06:00:00.000Z"; // 11:30 IST

/** In-memory BridgeStore. */
function memStore(seed: { sessions?: SessionLite[]; cardio?: CardioLite[]; bodyweights?: BodyweightLite[]; food?: FoodEntryLite[]; sent?: string[]; daily?: HealthDailyRow[] } = {}) {
  const s = {
    sessions: [...(seed.sessions ?? [])], cardio: [...(seed.cardio ?? [])], bodyweights: [...(seed.bodyweights ?? [])],
    food: [...(seed.food ?? [])], sent: new Set(seed.sent ?? []), daily: [...(seed.daily ?? [])],
    pending: null as PendingPull | null, pushed: 0, inserted: { sessions: [] as Row[], cardio: [] as Row[], bodyweights: [] as Row[] },
    merges: [] as { id: string; metrics: SessionMetrics }[],
  };
  const after = <T extends { server_updated_at: string }>(rows: T[], c: string, limit: number) =>
    rows.filter((r) => tsMicros(r.server_updated_at) > tsMicros(c)).sort((a, b) => tsMicros(a.server_updated_at) - tsMicros(b.server_updated_at)).slice(0, limit);
  const between = <T extends { date_key: string }>(rows: T[], a: string, b: string) => rows.filter((r) => r.date_key >= a && r.date_key <= b);
  const store: BridgeStore = {
    changedSessions: async (_u, c, l) => after(s.sessions, c, l),
    changedCardio: async (_u, c, l) => after(s.cardio, c, l),
    changedBodyweights: async (_u, c, l) => after(s.bodyweights, c, l),
    latestBodyweightKg: async () => 80,
    foodEntriesBetween: async (_u, a, b) => between(s.food, a, b),
    sentIds: async (_u, ids) => new Set(ids.filter((i) => s.sent.has(i))),
    setPending: async (_u, p) => { s.pending = p; },
    healthDailyByIds: async (_u, ids) => s.daily.filter((d) => ids.includes(d.id)),
    upsertHealthDaily: async (rows) => { for (const r of rows) { s.daily = s.daily.filter((d) => d.id !== r.id); s.daily.push(r); } },
    bodyweightsOn: async (_u, keys) => s.bodyweights.filter((b) => keys.includes(b.date_key)),
    upsertBodyweights: async (rows) => { s.inserted.bodyweights.push(...rows); },
    sessionsBetween: async (_u, a, b) => between(s.sessions, a, b),
    cardioBetween: async (_u, a, b) => between(s.cardio, a, b),
    insertSessions: async (rows) => { s.inserted.sessions.push(...rows); },
    insertCardio: async (rows) => { s.inserted.cardio.push(...rows); },
    updateSessionMetrics: async (_u, id, _rev, metrics) => { s.merges.push({ id, metrics }); return true; },
    markPushed: async () => { s.pushed++; },
  };
  return { store, s };
}

const session = (id: string, sut: string, over: Partial<SessionLite> = {}): SessionLite => ({
  id, created_at: "2026-12-10T03:00:00Z", rev: 3, server_updated_at: sut, deleted_at: null, status: "completed", name: "Push day",
  date_key: "2026-12-10", started_at: "2026-12-10T03:00:00Z", ended_at: "2026-12-10T04:10:00Z", active_ms: 60 * 60_000, metrics: null, ...over,
});
const cardio = (id: string, sut: string, over: Partial<CardioLite> = {}): CardioLite => ({
  id, created_at: "2026-12-10T05:00:00Z", rev: 1, server_updated_at: sut, deleted_at: null, date_key: "2026-12-10",
  started_at: "2026-12-10T04:15:00Z", type: "incline walk", duration_min: 20, distance_km: 1.8, notes: "", metrics: null, ...over,
});
const bw = (id: string, sut: string, over: Partial<BodyweightLite> = {}): BodyweightLite => ({
  id, created_at: "2026-12-10T01:00:00Z", rev: 1, server_updated_at: sut, deleted_at: null, date_key: "2026-12-10",
  measured_at: "2026-12-10T01:00:00Z", weight_kg: 80.123, note: "", ...over,
});

const ctx = { userId: U, cursor: "2026-12-01T00:00:00+00:00", backfillFrom: "2026-11-11T00:00:00+00:00", nutritionThrough: "2026-12-10", tz: IST, nowMs: Date.parse(NOW) };

describe("buildPull", () => {
  it("sends Dusk data and filters Health / Hevy echoes", async () => {
    const { store } = memStore({
      sessions: [
        session("s1", "2026-12-10T05:00:00.000001+00:00"),
        session("s2", "2026-12-10T05:00:01+00:00", { metrics: { source: "hevy" } }),
        session("s3", "2026-12-10T05:00:02+00:00", { status: "in_progress" }),
        session("s4", "2026-12-10T05:00:03+00:00", { deleted_at: "2026-12-10T05:00:03Z" }),
        session("s5", "2026-12-10T05:00:04+00:00", { metrics: { source: "apple_health", externalId: "health:x|y" } }),
        session("old", "2026-12-10T05:00:05+00:00", { date_key: "2026-10-01" }),
      ],
      cardio: [cardio("c1", "2026-12-10T05:01:00+00:00"), cardio("c2", "2026-12-10T05:01:01+00:00", { metrics: { source: "apple_health" } })],
      bodyweights: [bw("b1", "2026-12-10T05:02:00+00:00"), bw("b2", "2026-12-10T05:02:01+00:00", { note: "Apple Health" })],
    });
    const { response, pending } = await buildPull(store, ctx);
    expect(response.items.map((i) => i.id)).toEqual(["session:s1", "cardio:c1", "bw:b1"]);
    expect(response.workouts[0]).toEqual({
      kind: "workout", id: "session:s1", activity: "Traditional Strength Training",
      start: "2026-12-10T08:30:00+05:30", end: "2026-12-10T09:40:00+05:30", durationMin: 60,
      kcal: 320, distanceKm: null, name: "Push day",
    });
    expect(response.workouts[1]).toMatchObject({ activity: "Walking", name: "Incline walk", durationMin: 20, distanceKm: 1.8, kcal: 133 });
    expect(response.bodyweights[0]).toEqual({ kind: "bodyweight", id: "bw:b1", date: "2026-12-10T06:30:00+05:30", kg: 80.12 });
    expect(response.cursor).toBe("2026-12-10T05:02:01+00:00");
    expect(response.count).toBe(3);
    expect(pending).toEqual({ cursor: response.cursor, ids: ["session:s1", "cardio:c1", "bw:b1"], nutritionThrough: null });
    const wire = toWire(response) as { workouts: Record<string, unknown>[]; items: Record<string, unknown>[] };
    expect("distanceKm" in wire.workouts[0]).toBe(false);
    expect(wire.workouts[0].kcal).toBe(320);
    expect("distanceKm" in wire.items[0]).toBe(false);
  });

  it("never re-sends acknowledged items", async () => {
    const { store } = memStore({ sessions: [session("s1", "2026-12-10T05:00:00+00:00")], sent: ["session:s1"] });
    const { response } = await buildPull(store, ctx);
    expect(response.count).toBe(0);
    expect(response.cursor).toBe("2026-12-10T05:00:00+00:00");
  });

  it("keeps the cursor when nothing changed", async () => {
    const { store } = memStore();
    const { response } = await buildPull(store, ctx);
    expect(response).toMatchObject({ count: 0, cursor: ctx.cursor, items: [] });
  });

  it("caps items and resumes from the cursor", async () => {
    const rows = Array.from({ length: MAX_ITEMS + 30 }, (_, i) => bw(`b${i}`, new Date(Date.parse("2026-12-05T00:00:00Z") + i * 1000).toISOString()));
    const { store, s } = memStore({ bodyweights: rows });
    const first = await buildPull(store, ctx);
    expect(first.response.count).toBe(MAX_ITEMS);
    for (const id of first.pending.ids) s.sent.add(id);
    const second = await buildPull(store, { ...ctx, cursor: first.response.cursor });
    expect(second.response.count).toBe(30);
    expect(new Set([...first.pending.ids, ...second.pending.ids]).size).toBe(MAX_ITEMS + 30);
  });

  it("sends nutrition for finished days only", async () => {
    const snap = { name: "Rice", brand: null, servingQty: 100, servingUnit: "g" as const, servingGrams: 100, nutrients: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, micros: {} }, source: "manual" as const };
    const food = (date: string, group: string | null): FoodEntryLite => ({ date_key: date, logged_at: `${date}T07:00:00Z`, group_label: group, quantity: 200, unit: "g", snapshot: snap, deleted_at: null });
    const { store } = memStore({ food: [food("2026-12-09", "Lunch"), food("2026-12-10", "Lunch"), food("2026-12-10", "Dinner"), food("2026-12-11", "Lunch")] });
    const { response, pending } = await buildPull(store, { ...ctx, nutritionThrough: "2026-12-08" });
    expect(response.nutrition.map((n) => n.id)).toEqual(["nut:2026-12-09:lunch", "nut:2026-12-10:lunch", "nut:2026-12-10:dinner"]);
    expect(response.nutrition[0]).toMatchObject({ kcal: 260, proteinG: 5.4, carbsG: 56, fatG: 0.6, fiberG: 0.8, label: "Lunch", date: "2026-12-09T12:30:00+05:30" });
    expect(pending.nutritionThrough).toBe("2026-12-10");
  });
});

describe("push", () => {
  it("parses daily values leniently", () => {
    const p = parsePush({
      steps: [{ date: "11 Dec 2026", value: "8,234" }, { date: "2026-12-11", value: 9000 }, { date: "bad", value: 1 }],
      restingHr: [{ date: "2026-12-11", value: "58 bpm" }, { date: "2026-12-11", value: 62 }],
      bodyFatPct: [{ date: "2026-12-11 07:00", value: 0.2 }, { date: "2026-12-11 09:00", value: "19.5%" }],
      weightKg: [{ date: "11 Dec 2026 at 7:42 AM", value: "72.4 kg" }, { date: "11 Dec 2026 at 6:00 AM", value: 73 }, { date: "2026-12-11", value: "5 kg" }],
      sleep: [{ start: "10 Dec 2026 at 11:00 PM", end: "11 Dec 2026 at 6:30 AM", stage: "Core" }, { start: "x", end: "y" }],
    }, IST);
    expect(p.daily.get("2026-12-11")).toEqual({ steps: 9000, resting_hr: 60, body_fat_pct: 19.5, sleep_min: 450 });
    expect(p.weights.get("2026-12-11")).toEqual({ ms: Date.parse("2026-12-11T02:12:00Z"), kg: 72.4 });
    expect(p.skipped).toBe(3);
  });

  it("merges daily rows without erasing", () => {
    const prev = mergeDaily(U, "2026-12-11", { steps: 5000, sleep_min: 400 }, undefined, NOW)!;
    expect(prev).toMatchObject({ id: "hd-2026-12-11", rev: 1, source: "Apple Health", device_id: "health-bridge", steps: 5000 });
    const next = mergeDaily(U, "2026-12-11", { steps: 9000 }, prev, "2026-12-11T10:00:00.000Z")!;
    expect(next).toMatchObject({ rev: 2, steps: 9000, sleep_min: 400, created_at: NOW });
    expect(mergeDaily(U, "2026-12-11", { steps: 9000 }, next, NOW)).toBeNull();
  });

  it("plans workouts like the importer", () => {
    const dusk = session("s1", "x", { started_at: "2026-12-10T03:00:00Z", ended_at: "2026-12-10T04:10:00Z" });
    const existingCardio = cardio("c1", "x", { started_at: "2026-12-10T12:00:00Z", duration_min: 30 });
    const ws = parsePush({
      workouts: [
        { activity: "Traditional Strength Training", start: "2026-12-10T08:35:00+05:30", end: "2026-12-10T09:38:00+05:30", kcal: "310 kcal", avgHr: "121", source: "Bevel" },
        { activity: "Walking", start: "2026-12-10T17:35:00+05:30", end: "2026-12-10T18:00:00+05:30", source: "Apple Watch" }, // overlaps c1
        { activity: "Running", start: "2026-12-11T06:00:00+05:30", end: "2026-12-11T06:30:00+05:30", distanceKm: "5.2 km", source: "Apple Watch" },
        { activity: "Traditional Strength Training", start: "2026-12-11T18:00:00+05:30", end: "2026-12-11T19:00:00+05:30" },
        { activity: "Mixed Cardio", start: "2026-12-11T20:00:00+05:30", end: "2026-12-11T20:20:00+05:30" },
        { activity: "Running", start: "2026-12-11T21:00:00+05:30", end: "2026-12-11T21:30:00+05:30", source: "Shortcuts" }, // Dusk echo
      ],
    }, IST).workouts;
    const plan = planWorkouts(U, ws, [dusk], [existingCardio], IST, NOW);
    expect(plan.skipped).toBe(2);
    expect(plan.merges).toHaveLength(1);
    expect(plan.merges[0]).toMatchObject({ id: "s1", prevRev: 3 });
    expect(plan.merges[0].metrics).toMatchObject({ avgHr: 121, activeKcal: 310, source: "apple_health", sourceApp: "Bevel" });
    expect(plan.merges[0].metrics.externalIds).toEqual(["health:HKWorkoutActivityTypeTraditionalStrengthTraining|2026-12-10T03:05:00.000Z"]);
    expect(plan.newSessions).toHaveLength(1);
    expect(plan.newSessions[0]).toMatchObject({
      user_id: U, rev: 1, device_id: "health-bridge", status: "completed", name: "Strength training", date_key: "2026-12-11",
      started_at: "2026-12-11T12:30:00.000Z", active_ms: 3_600_000, notes: "", rest_timer: null,
    });
    expect(plan.newCardio.map((c) => [c.type, c.distance_km, c.speed_kmh, c.notes])).toEqual([["run", 5.2, 10.4, ""], ["other", null, null, "Mixed cardio"]]);
    // Same push again: everything is known.
    const again = planWorkouts(U, ws, [dusk, ...plan.newSessions as unknown as SessionLite[]], [existingCardio, ...plan.newCardio as unknown as CardioLite[]], IST, NOW);
    expect(again.newSessions.length + again.newCardio.length).toBe(0);
  });

  it("applies a push: daily, weight rules, counts", async () => {
    const { store, s } = memStore({
      bodyweights: [
        bw("own", "x", { date_key: "2026-12-09", note: "" }),
        bw("hl", "x", { date_key: "2026-12-10", note: "Apple Health", weight_kg: 80, measured_at: "2026-12-10T01:00:00Z" }),
      ],
    });
    const res = await applyPush(store, { userId: U, tz: IST, nowIso: NOW }, {
      steps: [{ date: "2026-12-10", value: 7000 }],
      weightKg: [
        { date: "2026-12-09T08:00:00+05:30", value: 79 }, // Dusk already has a weight -> skipped
        { date: "2026-12-10T08:00:00+05:30", value: 79.6 }, // updates the Health row
        { date: "2026-12-11T08:00:00+05:30", value: 79.4 }, // new
      ],
    });
    expect(res).toEqual({ ok: true, days: 1, bodyweights: 2, workouts: 0, skipped: 1 });
    expect(s.inserted.bodyweights.find((r) => r.id === "hl")).toMatchObject({ weight_kg: 79.6, rev: 2, note: "Apple Health" });
    expect(s.inserted.bodyweights.find((r) => r.date_key === "2026-12-11")).toMatchObject({ rev: 1, note: "Apple Health", device_id: "health-bridge" });
    expect(s.daily[0]).toMatchObject({ id: "hd-2026-12-10", steps: 7000 });
    expect(s.pushed).toBe(1);
  });
});
