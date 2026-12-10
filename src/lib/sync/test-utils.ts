/** Test helpers (not shipped to the browser): fixtures for every table and an in-memory SyncRemote. */
import { FitnessDB, __setDb } from "../db";
import type { SyncedRecord } from "../types";
import type { BaseRow } from "./mappers";
import { RemoteError, type SyncRemote } from "./remote";
import type { SyncRecordMap, SyncTable } from "./tables";

export function freshDb(): FitnessDB {
  const db = new FitnessDB(`test-${crypto.randomUUID()}`);
  __setDb(db);
  return db;
}

const T0 = "2026-01-05T08:00:00.000Z";
const base = (id: string, extra: Partial<SyncedRecord> = {}): SyncedRecord => ({
  id, createdAt: T0, updatedAt: "2026-01-05T09:30:00.000Z", deletedAt: null, rev: 3, ...extra,
});

export const FIXTURES: { [T in SyncTable]: SyncRecordMap[T] } = {
  settings: {
    ...base("settings"),
    id: "settings",
    profile: { name: "A", birthDate: "1995-04-01", sex: "male", heightCm: 178.5 },
    weightUnit: "kg",
    massUnit: "g",
    timezone: "Asia/Kolkata",
    goals: { bodyweightKg: 80, weeklyRatePct: -0.5, phase: "cut" },
    nutritionTargets: { calories: 2200, protein: 170, carbs: null, fat: 70, fiber: 30 },
    rest: { mainSec: 180, compoundSec: 120, isolationSec: 90, autoStart: true, sound: false, vibrate: true },
    notifications: { restTimer: true, weighInReminder: false, inhalerReminder: true },
    appearance: { reducedMotion: "system" },
    measurementSites: ["waist", "chest"],
    training: { showRirInput: true, showPrevious: false },
    gym: { barKg: 20, platesKg: [20, 10, 5, 2.5], dumbbellsKg: [5, 7.5, 10, 12.5], smallestBarbellJumpKg: 5, hasCables: true, hasSmith: false, smithBarKg: null, cableNote: "Odd pins" },
  },
  exercises: {
    ...base("back-squat"),
    name: "Back squat",
    aliases: ["squat"],
    category: "compound",
    pattern: "squat",
    primaryMuscles: ["quads", "glutes"],
    secondaryMuscles: ["adductors"],
    equipment: "barbell",
    loadType: "weight",
    mediaId: "Barbell_Squat",
    mediaNote: null,
    setup: ["Bar on traps"],
    instructions: ["Sit down", "Stand up"],
    mistakes: [],
    variations: ["Front squat"],
    isCustom: false,
  },
  programs: {
    ...base("program-ppl-block-1"),
    name: "PPL",
    startDate: "2026-01-05",
    weeks: 8,
    calibrationWeeks: [1],
    deloadWeek: 7,
    active: true,
    days: [{ id: "d1", order: 0, name: "Push 1", focus: "Chest", kind: "lift", exercises: [], notes: "" }],
    rules: ["Add weight when you hit the top of the range"],
    source: "coach",
  },
  sessions: {
    ...base("11111111-1111-4111-8111-111111111111"),
    programId: "program-ppl-block-1",
    programDayId: "d1",
    programDayOrder: 0,
    name: "Push 1",
    dateKey: "2026-01-05",
    programWeek: 1,
    isCalibration: true,
    isDeload: false,
    status: "completed",
    startedAt: "2026-01-05T08:01:00.000Z",
    endedAt: "2026-01-05T09:10:00.000Z",
    activeMs: 4_100_000,
    pausedMs: 0,
    interruptedMs: 12_000,
    segmentStartedAt: null,
    lastSeenAt: "2026-01-05T09:10:00.000Z",
    currentExerciseId: null,
    restTimer: { setId: "s1", startedAt: "2026-01-05T08:30:00.000Z", durationSec: 120 },
    notes: "Felt good",
    safetyAck: true,
    stoppedForSafety: false,
    metrics: {
      source: "hevy",
      sourceApp: "Hevy",
      externalId: "hevy:2026-01-05T08:01|Push 1",
      avgHr: 121,
      maxHr: 168,
      effort: 11.4,
      hrZonesSec: [600, 1200, 900, 300, 60],
    },
  },
  sessionExercises: {
    ...base("22222222-2222-4222-8222-222222222222"),
    sessionId: "11111111-1111-4111-8111-111111111111",
    exerciseId: "back-squat",
    programExerciseId: null,
    order: 0,
    role: "main",
    prescription: null,
    notes: "",
    restSec: 180,
  },
  sets: {
    ...base("33333333-3333-4333-8333-333333333333"),
    sessionId: "11111111-1111-4111-8111-111111111111",
    workoutExerciseId: "22222222-2222-4222-8222-222222222222",
    exerciseId: "back-squat",
    order: 1,
    kind: "top",
    targetWeight: 100,
    targetRepMin: 5,
    targetRepMax: 8,
    targetRir: 2,
    weight: 102.5,
    reps: 6,
    rir: 1.5,
    completedAt: "2026-01-05T08:20:00.000Z",
    isPr: true,
    metrics: { rpe: 8.5, sourceType: "failure" },
  },
  recommendations: {
    ...base("44444444-4444-4444-8444-444444444444"),
    programId: "program-ppl-block-1",
    programExerciseId: "pe-1",
    exerciseId: "back-squat",
    kind: "increase",
    fromWeight: 102.5,
    toWeight: 105,
    reason: "Hit the top of the range",
    basedOnSessionIds: ["11111111-1111-4111-8111-111111111111"],
    status: "pending",
    decidedAt: null,
  },
  foods: {
    ...base("55555555-5555-4555-8555-555555555555"),
    name: "Egg",
    brand: null,
    servingQty: 1,
    servingUnit: "piece",
    servingGrams: 50,
    nutrients: { calories: 72, protein: 6.3, carbs: 0.4, fat: 4.8, fiber: null, micros: { sodium_mg: 71 } },
    source: "label",
    sourceNote: null,
    favorite: true,
    archived: false,
    lastUsedAt: "2026-01-05T07:00:00.000Z",
  },
  meals: {
    ...base("66666666-6666-4666-8666-666666666666"),
    name: "Breakfast",
    items: [{ foodId: "55555555-5555-4555-8555-555555555555", quantity: 3, unit: "piece" }],
    favorite: false,
    lastUsedAt: null,
  },
  foodEntries: {
    ...base("77777777-7777-4777-8777-777777777777"),
    dateKey: "2026-01-05",
    loggedAt: "2026-01-05T07:00:00.000Z",
    foodId: "55555555-5555-4555-8555-555555555555",
    mealId: null,
    group: "morning",
    quantity: 3,
    unit: "piece",
    snapshot: {
      name: "Egg", brand: null, servingQty: 1, servingUnit: "piece", servingGrams: 50,
      nutrients: { calories: 72, protein: 6.3, carbs: 0.4, fat: 4.8, fiber: null, micros: {} }, source: "label",
    },
    clientOpId: "op-1",
  },
  bodyweights: {
    ...base("88888888-8888-4888-8888-888888888888"),
    dateKey: "2026-01-05",
    measuredAt: "2026-01-05T06:30:00.000Z",
    weightKg: 82.4,
    note: "",
  },
  measurements: {
    ...base("99999999-9999-4999-8999-999999999999"),
    dateKey: "2026-01-05",
    measuredAt: "2026-01-05T06:35:00.000Z",
    site: "waist",
    valueCm: 84.5,
    note: "navel",
  },
  cardio: {
    ...base("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
    dateKey: "2026-01-05",
    startedAt: null,
    sessionId: "11111111-1111-4111-8111-111111111111",
    type: "incline walk",
    durationMin: 20,
    distanceKm: null,
    inclinePct: 12,
    resistance: null,
    speedKmh: 5.2,
    avgHr: 128,
    metrics: null,
    notes: "",
  },
  checkins: {
    ...base("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
    dateKey: "2026-01-05",
    sleepHours: 7.5,
    sleepQuality: 4,
    energy: null,
    soreness: 2,
    readiness: 4,
    notes: "",
  },
  healthDaily: {
    ...base("cccccccc-cccc-4ccc-8ccc-cccccccccccc"),
    dateKey: "2026-01-05",
    steps: 8234,
    activeKcal: 512.5,
    walkingKm: 6.1,
    flights: null,
    restingHr: 58,
    hrvMs: 47.2,
    vo2max: null,
    bodyFatPct: 15.4,
    sleepMin: 435,
    source: "shortcut",
  },
};

/**
 * In-memory SyncRemote that behaves like the Postgres schema: upsert keyed by
 * id, server_updated_at stamped from a monotonic clock, pull ordered by it.
 */
export class FakeRemote implements SyncRemote {
  tables = new Map<string, Map<string, BaseRow>>();
  upsertCalls = 0;
  /** Throw on the next N upserts. */
  failUpserts = 0;
  failWith: "network" | "server" = "server";
  /** Remote table names the server does not have (a migration not run yet). */
  missingTables = new Set<string>();
  private clock = Date.parse("2026-02-01T00:00:00.000Z");

  private tableOf(name: string) {
    let t = this.tables.get(name);
    if (!t) this.tables.set(name, (t = new Map()));
    return t;
  }

  rows(name: string): BaseRow[] {
    return [...this.tableOf(name).values()];
  }

  /** Simulate a write from another device. */
  serverWrite(name: string, row: BaseRow) {
    this.tableOf(name).set(row.id, { ...row, server_updated_at: new Date(++this.clock).toISOString() });
  }

  private assertTable(table: string) {
    if (this.missingTables.has(table)) {
      throw new RemoteError(`${table}: Could not find the table 'public.${table}' in the schema cache (PGRST205)`, false, true);
    }
  }

  async upsert(table: string, rows: BaseRow[]) {
    this.upsertCalls++;
    this.assertTable(table);
    if (this.failUpserts > 0) {
      this.failUpserts--;
      throw new RemoteError(this.failWith === "network" ? "TypeError: Failed to fetch" : `${table}: boom (23503)`, this.failWith === "network");
    }
    for (const r of rows) this.serverWrite(table, structuredClone(r));
  }

  async pullSince(table: string, since: string | null, limit: number) {
    this.assertTable(table);
    return this.rows(table)
      .filter((r) => !since || Date.parse(r.server_updated_at!) > Date.parse(since))
      .sort((a, b) => Date.parse(a.server_updated_at!) - Date.parse(b.server_updated_at!) || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }
}
