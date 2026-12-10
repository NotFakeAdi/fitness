import { describe, expect, it } from "vitest";
import { dumbbellGaps, getGym, gymPlates, normalizeGym, OWNER_GYM, standardGym, weightRange } from "./gym";
import { defaultSettings } from "./settings";
import { backoffLoad, dumbbellGap, nextLoad, platesPerSide, plateStep, prevLoad, reduceLoad, roundLoad } from "./training/loads";
import { evaluate, prescribe } from "./training/progression";
import type { GymInventory, ProgramExercise, Settings } from "./types";

const base = defaultSettings("2026-01-01T00:00:00.000Z");

describe("getGym", () => {
  it("settings without gym (older installs) keep the owner's gym", () => {
    const { gym: _g, ...legacy } = base;
    void _g;
    expect(getGym(legacy as Settings)).toBe(OWNER_GYM);
    expect(getGym(undefined)).toBe(OWNER_GYM);
    expect(OWNER_GYM.dumbbellsKg).not.toContain(27.5);
  });
  it("new installs get a standard commercial gym", () => {
    const g = getGym(base);
    expect(g.barKg).toBe(20);
    expect(g.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(g.dumbbellsKg[0]).toBe(2.5);
    expect(g.dumbbellsKg.at(-1)).toBe(50);
    expect(g.dumbbellsKg).toHaveLength(20);
    expect(g).toMatchObject({ smallestBarbellJumpKg: 2.5, hasCables: true, hasSmith: true, smithBarKg: null });
  });
  it("a saved inventory wins and is cleaned", () => {
    const gym = { ...standardGym(), platesKg: [5, 20, 20, -1], dumbbellsKg: [] } as GymInventory;
    const g = getGym({ gym });
    expect(g.platesKg).toEqual([20, 5]);
    expect(g.dumbbellsKg).toEqual(OWNER_GYM.dumbbellsKg); // empty rack falls back
  });
  it("normalizes junk from sync", () => {
    const g = normalizeGym({ barKg: Number.NaN, smallestBarbellJumpKg: 0, smithBarKg: -2, cableNote: "  " } as Partial<GymInventory>);
    expect(g.barKg).toBe(20);
    expect(g.smallestBarbellJumpKg).toBe(2.5);
    expect(g.smithBarKg).toBeNull();
    expect(g).not.toHaveProperty("cableNote");
  });
  it("lb standard gym stores kg that reads back as lb sizes", () => {
    const g = standardGym("lb");
    expect(gymPlates(g, "lb")).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(gymPlates({ ...g, barKg: g.barKg }, "lb")[0]).toBe(45);
  });
});

describe("helpers", () => {
  it("weightRange", () => {
    expect(weightRange(2.5, 10, 2.5)).toEqual([2.5, 5, 7.5, 10]);
    expect(weightRange(5, 1, 1)).toEqual([]);
    expect(weightRange(1, 2, 0)).toEqual([]);
  });
  it("dumbbellGaps finds missing rack weights", () => {
    expect(dumbbellGaps(OWNER_GYM.dumbbellsKg)).toEqual([27.5, 32.5, 37.5, 42.5]);
    expect(dumbbellGaps(standardGym().dumbbellsKg)).toEqual([]);
  });
});

describe("plate breakdown with custom plates", () => {
  const gym: GymInventory = { ...standardGym(), barKg: 15, platesKg: [20, 10, 2], smallestBarbellJumpKg: 4 };
  it("only loads the plates the gym has", () => {
    const b = platesPerSide(83, { unit: "kg", bar: gym.barKg, plates: gymPlates(gym, "kg") });
    expect(b.perSide).toEqual([20, 10, 2, 2]);
    expect(b.exact).toBe(true);
    expect(plateStep("kg", gymPlates(gym, "kg"))).toBe(4);
    expect(platesPerSide(60, { unit: "kg", bar: 15, plates: gymPlates(gym, "kg") }).remainder).toBe(1);
  });
  it("barbell rounding uses the gym's bar and jump", () => {
    expect(roundLoad("barbell", 10, "nearest", gym)).toBe(15);
    expect(roundLoad("barbell", 60, "nearest", gym)).toBe(59);
    expect(nextLoad("barbell", 59, null, gym)).toBe(63);
    expect(prevLoad("barbell", 17, null, gym)).toBeNull();
  });
});

describe("dumbbell rounding with gaps", () => {
  // 2.5 kg steps to 20, then 24, 30 (no 22.5, 25, 27.5).
  const gym: GymInventory = { ...standardGym(), dumbbellsKg: [10, 12.5, 15, 17.5, 20, 24, 30] };
  it("snaps to weights that exist", () => {
    expect(roundLoad("dumbbell", 22, "nearest", gym)).toBe(20);
    expect(roundLoad("dumbbell", 22.5, "up", gym)).toBe(24);
    expect(roundLoad("dumbbell", 27, "down", gym)).toBe(24);
    expect(nextLoad("dumbbell", 20, null, gym)).toBe(24);
    expect(nextLoad("dumbbell", 30, null, gym)).toBeNull();
    expect(dumbbellGap(24, gym)).toBe(6);
    expect(backoffLoad("dumbbell", 30, gym)).toBe(24);
    expect(reduceLoad("dumbbell", 24, gym)).toBe(20);
  });
  it("progression jumps the gap in the user's rack", () => {
    const pe = {
      id: "pe1", exerciseId: "db-press", role: "accessory", progression: "double", sets: 3, repMin: 8, repMax: 12,
      startWeight: 20, increment: null, targetRir: 2, backoffSets: null, backoffRepMin: null, backoffRepMax: null, backoffStartWeight: null,
      restSec: null, perSide: false, notes: "",
    } as unknown as ProgramExercise;
    const run = (reps: number) => {
      const sets = [1, 2, 3].map(() => ({ kind: "working" as const, weight: 20, reps, rir: 2, completed: true }));
      return evaluate(pe, { loadKind: "dumbbell", lowerBody: false, gym }, [{ sessionId: "s1", dateKey: "2026-01-02", isDeload: false, isCalibration: false, sets }]);
    };
    // The gap to 24 is 4 kg (> 2.5), so the existing rule asks for 2 extra reps first.
    const hold = run(12);
    expect(hold?.kind).toBe("hold");
    expect(hold?.reason).toContain("4 kg jump");
    expect(run(14)?.toWeight).toBe(24);
    expect(prescribe(pe, { loadKind: "dumbbell", isCalibration: false, isDeload: false, gym }).sets[0].targetWeight).toBe(20);
  });
});
