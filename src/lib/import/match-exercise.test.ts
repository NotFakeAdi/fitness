import { describe, expect, it } from "vitest";
import { buildSeedExercises } from "@/lib/seed/exercises";
import type { Exercise } from "@/lib/types";
import { canonicalName, createExerciseMatcher, customExerciseFromName, matchExercise, splitQualifier } from "./match-exercise";

const lib = buildSeedExercises("2026-01-01T00:00:00.000Z");
const m = createExerciseMatcher(lib);
const id = (name: string) => m(name)?.id ?? null;

describe("canonicalName / splitQualifier", () => {
  it("normalises case, punctuation, plurals, abbreviations and joined words", () => {
    expect(canonicalName("Bicep Curls (DB)")).toBe("bicep curl dumbbell");
    expect(canonicalName("Pull-Up")).toBe(canonicalName("Pull Ups"));
    expect(canonicalName("Pullup")).toBe(canonicalName("pull up"));
    expect(canonicalName("Triceps Pushdown")).toBe(canonicalName("Tricep Push Down"));
    expect(canonicalName("Dumbbell Flyes")).toBe("dumbbell fly");
  });
  it("splits a trailing bracket", () => {
    expect(splitQualifier("Bench Press (Barbell)")).toEqual({ base: "Bench Press", qualifier: "Barbell" });
    expect(splitQualifier("Plank")).toEqual({ base: "Plank", qualifier: null });
  });
});

describe("matchExercise against the seed library", () => {
  it.each([
    ["Bench Press (Barbell)", "barbell-bench-press"],
    ["Bench Press (Dumbbell)", "db-bench-press"],
    ["Squat (Barbell)", "back-squat"],
    ["Deadlift (Barbell)", "deadlift"],
    ["Romanian Deadlift (Barbell)", "barbell-rdl"],
    ["Romanian Deadlift (Dumbbell)", "db-rdl"],
    ["Lat Pulldown (Cable)", "lat-pulldown"],
    ["Bicep Curl (Dumbbell)", "db-curl"],
    ["Bicep Curl (Barbell)", "barbell-curl"],
    ["Hammer Curl (Dumbbell)", "hammer-curl"],
    ["Lateral Raise (Dumbbell)", "db-lateral-raise"],
    ["Lateral Raise (Cable)", "cable-lateral-raise"],
    ["Shoulder Press (Dumbbell)", "db-shoulder-press"],
    ["Overhead Press (Barbell)", "overhead-press"],
    ["Incline Bench Press (Dumbbell)", "incline-db-press"],
    ["Leg Press (Machine)", "leg-press"],
    ["Leg Extension (Machine)", "leg-extension"],
    ["Lying Leg Curl (Machine)", "lying-leg-curl"],
    ["Hip Thrust (Barbell)", "barbell-hip-thrust"],
    ["Triceps Pushdown", "triceps-pushdown"],
    ["Triceps Rope Pushdown", "rope-pushdown"],
    ["Skullcrusher (Barbell)", "skull-crusher"],
    ["Pull Up", "pull-up"],
    ["Chin Up", "chin-up"],
    ["Push Up", "push-up"],
    ["Plank", "plank"],
    ["Face Pull", "face-pull"],
    ["Bent Over Row (Barbell)", "barbell-row"],
    ["Seated Cable Row - V Grip (Cable)", "seated-cable-row"],
    ["Butterfly (Pec Deck)", "pec-deck"],
    ["dumbbell bench press", "db-bench-press"],
  ])("%s -> %s", (name, want) => {
    expect(id(name)).toBe(want);
  });

  it("does not match when the equipment disagrees", () => {
    // "bicep curl" is an alias of the dumbbell curl; a kettlebell curl is a different lift.
    expect(id("Bicep Curl (Kettlebell)")).toBeNull();
    expect(id("Zercher Squat (Barbell)")).toBeNull();
    expect(id("Running")).toBeNull();
    expect(id("")).toBeNull();
  });

  it("matches a custom exercise created from the same source name, and skips deleted rows", () => {
    const custom = { ...customExerciseFromName("Zercher Squat (Barbell)"), id: "c1", createdAt: "", updatedAt: "", deletedAt: null, rev: 1 } as Exercise;
    expect(matchExercise("Zercher Squat (Barbell)", [...lib, custom])?.id).toBe("c1");
    expect(matchExercise("zercher squat (barbell)", [...lib, { ...custom, deletedAt: "2026-01-01T00:00:00.000Z" }])).toBeNull();
  });
});

describe("customExerciseFromName", () => {
  it("guesses equipment, pattern, category and muscles from the name", () => {
    const z = customExerciseFromName("Zercher Squat (Barbell)");
    expect(z).toMatchObject({ name: "Zercher Squat (Barbell)", isCustom: true, equipment: "barbell", pattern: "squat", category: "compound", loadType: "weight" });
    expect(z.primaryMuscles).toEqual(["quads", "glutes"]);

    const kb = customExerciseFromName("Bicep Curl (Kettlebell)");
    expect(kb).toMatchObject({ equipment: "other", category: "isolation", primaryMuscles: ["biceps"] });

    const run = customExerciseFromName("Running");
    expect(run).toMatchObject({ pattern: "cardio", loadType: "bodyweight", primaryMuscles: [] });

    const mystery = customExerciseFromName("Mystery Move");
    expect(mystery).toMatchObject({ equipment: "other", pattern: "isolation", primaryMuscles: [] });

    expect(customExerciseFromName("Muscle Up (Assisted)")).toMatchObject({ equipment: "assisted machine", loadType: "assisted" });
    expect(customExerciseFromName("Dragon Flag")).toMatchObject({ primaryMuscles: [] });
  });
});
