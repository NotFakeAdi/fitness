import { describe, expect, it } from "vitest";
import { buildSeedExercises, SEED_EXERCISE_IDS } from "../seed/exercises";
import { SEED_EXERCISE_COUNT, SEED_EXERCISES_VERSION, seedExercisesVersion } from "../seed/exercises-version";
import { buildSeedProgram } from "../seed/program";
import { filterExercises, DEFAULT_FILTERS, mediaUrls, monogram, MUSCLES, searchScore } from "./catalog";
import { buildExerciseHistory, programmeExerciseIds, programmeUsage } from "./history";
import type { WorkoutSession, WorkoutSet } from "../types";

const NOW = "2026-12-10T00:00:00.000Z";
const seed = buildSeedExercises(NOW);
const program = buildSeedProgram(NOW);
const ids = new Set(seed.map((e) => e.id));

describe("seed exercise library", () => {
  it("has a useful number of exercises", () => {
    expect(seed.length).toBeGreaterThanOrEqual(60);
    expect(seed.length).toBeLessThanOrEqual(130);
  });

  it("contains every programme exerciseId with exactly that id", () => {
    const missing: string[] = [];
    for (const d of program.days) for (const pe of d.exercises) if (!ids.has(pe.exerciseId)) missing.push(pe.exerciseId);
    expect(missing).toEqual([]);
  });

  it("has unique ids", () => {
    expect(ids.size).toBe(seed.length);
  });

  it("matches the version constants app start uses to skip loading the seed", () => {
    // If this fails after editing the seed, copy the received values into lib/seed/exercises-version.ts.
    expect(SEED_EXERCISE_IDS).toEqual(seed.map((e) => e.id));
    expect({ count: SEED_EXERCISE_COUNT, version: SEED_EXERCISES_VERSION })
      .toEqual({ count: seed.length, version: seedExercisesVersion(SEED_EXERCISE_IDS) });
  });

  it("gives every exercise non-empty instructions, setup and mistakes", () => {
    for (const e of seed) {
      expect(e.instructions.length, e.id).toBeGreaterThan(0);
      expect(e.instructions.every((s) => s.trim().length > 0), e.id).toBe(true);
      expect(e.setup.length, e.id).toBeGreaterThan(0);
      expect(e.mistakes.length, e.id).toBeGreaterThan(0);
      expect(e.name.trim().length, e.id).toBeGreaterThan(0);
      expect(e.primaryMuscles.length, e.id).toBeGreaterThan(0);
    }
  });

  it("uses only known muscles and full record fields", () => {
    for (const e of seed) {
      for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) expect(MUSCLES, `${e.id}: ${m}`).toContain(m);
      expect(e.deletedAt).toBeNull();
      expect(e.rev).toBe(1);
      expect(e.createdAt).toBe(NOW);
      expect(e.isCustom).toBe(false);
    }
  });

  it("links variations to exercises that exist in the library", () => {
    for (const e of seed) for (const v of e.variations) expect(ids.has(v), `${e.id} -> ${v}`).toBe(true);
  });

  it("only explains media that exists", () => {
    for (const e of seed) if (e.mediaNote) expect(e.mediaId, e.id).not.toBeNull();
  });

  it("uses the programme's load types", () => {
    const by = new Map(seed.map((e) => [e.id, e]));
    expect(by.get("assisted-pull-up")!.loadType).toBe("assisted");
    expect(by.get("assisted-dip")!.loadType).toBe("assisted");
    expect(by.get("smith-ohp")!.loadType).toBe("plates");
    expect(by.get("smith-reverse-lunge")!.loadType).toBe("plates");
    expect(by.get("reverse-crunch")!.loadType).toBe("bodyweight");
    expect(by.get("chest-supported-row")!.equipment).toBe("machine");
    expect(by.get("overhead-triceps-extension")!.equipment).toBe("cable");
    expect(by.get("skull-crusher")!.equipment).toBe("barbell");
  });
});

describe("catalog helpers", () => {
  it("searches names and aliases", () => {
    const rdl = filterExercises(seed, { ...DEFAULT_FILTERS, query: "rdl" });
    expect(rdl.map((e) => e.id)).toContain("barbell-rdl");
    const ohp = filterExercises(seed, { ...DEFAULT_FILTERS, query: "military" });
    expect(ohp.map((e) => e.id)).toContain("overhead-press");
    expect(searchScore({ name: "Pull-Up", aliases: [] }, "pull up")).toBeGreaterThan(0);
    expect(searchScore({ name: "Leg Press", aliases: [] }, "bench")).toBe(0);
  });

  it("filters by programme membership", () => {
    const pids = programmeExerciseIds([program]);
    const res = filterExercises(seed, { ...DEFAULT_FILTERS, inProgramme: true }, pids);
    expect(res.length).toBe(pids.size);
  });

  it("builds media urls and monograms", () => {
    expect(mediaUrls(null)).toBeNull();
    expect(mediaUrls("Barbell_Squat")!.finish).toMatch(/Barbell_Squat\/1\.jpg$/);
    expect(monogram("Barbell Row")).toBe("BR");
  });

  it("lists programme usage", () => {
    const u = programmeUsage("lying-leg-curl", [program]);
    expect(u.map((x) => x.dayName)).toEqual(["Legs A", "Legs B"]);
  });
});

describe("history", () => {
  const session = (id: string, dateKey: string): WorkoutSession => ({
    id, dateKey, name: "Push 1", createdAt: NOW, updatedAt: NOW, deletedAt: null, rev: 1,
    programId: null, programDayId: null, programDayOrder: null, programWeek: null, isCalibration: false, isDeload: false,
    status: "completed", startedAt: NOW, endedAt: NOW, activeMs: 0, pausedMs: 0, interruptedMs: 0,
    segmentStartedAt: null, lastSeenAt: null, currentExerciseId: null, restTimer: null, notes: "", safetyAck: true, stoppedForSafety: false,
  });
  const set = (id: string, sessionId: string, weight: number | null, reps: number | null, kind: WorkoutSet["kind"] = "working", done = true): WorkoutSet => ({
    id, sessionId, workoutExerciseId: "we", exerciseId: "x", order: 0, kind, targetWeight: null, targetRepMin: null, targetRepMax: null,
    targetRir: null, weight, reps, rir: null, completedAt: done ? `${NOW.slice(0, 11)}10:0${id.length % 10}:00.000Z` : null, isPr: false,
    createdAt: NOW, updatedAt: NOW, deletedAt: null, rev: 1,
  });

  it("ignores unfinished and warm-up sets and finds the best set", () => {
    const h = buildExerciseHistory("x", [
      set("a", "s1", 20, 10, "warmup"),
      set("b", "s1", 60, 8, "top"),
      set("c", "s1", 55, 10, "backoff"),
      set("d", "s2", 62.5, 6, "top"),
      set("e", "s2", 100, 5, "working", false),
    ], [session("s1", "2026-12-03"), session("s2", "2026-12-08")], "weight");
    expect(h.sessions.map((s) => s.sessionId)).toEqual(["s2", "s1"]);
    expect(h.best!.weight).toBe(62.5);
    expect(h.totalSets).toBe(3);
    expect(h.bestE1rm!.e1rm).toBeCloseTo(76, 5); // 60 × (1 + 8/30)
  });

  it("treats less assistance as better and skips e1RM", () => {
    const h = buildExerciseHistory("x", [set("a", "s1", 40, 8), set("b", "s1", 35, 6)], [session("s1", "2026-12-03")], "assisted");
    expect(h.best!.weight).toBe(35);
    expect(h.bestE1rm).toBeNull();
  });

  it("returns an empty history with no sets", () => {
    const h = buildExerciseHistory("x", [], [], "weight");
    expect(h.sessions).toEqual([]);
    expect(h.best).toBeNull();
  });
});
