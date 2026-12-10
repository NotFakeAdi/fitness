import { describe, expect, it } from "vitest";
import { buildSeedProgram } from "@/lib/seed/program";
import type { ProgramExercise } from "@/lib/types";
import { backoffLoad, nextLoad, reduceLoad, roundLoad } from "./loads";
import { CALIBRATE_TEXT, evaluate, prescribe, prescriptionSummary, type ExercisePerformance, type LoggedSet } from "./progression";

const program = buildSeedProgram("2026-12-01T00:00:00.000Z");
const peOf = (exerciseId: string): ProgramExercise => {
  for (const d of program.days) {
    const pe = d.exercises.find((e) => e.exerciseId === exerciseId);
    if (pe) return structuredClone(pe);
  }
  throw new Error(exerciseId);
};

const top = (weight: number, reps: number, rir: number | null = 2): LoggedSet => ({ kind: "top", weight, reps, rir, completed: true });
const work = (weight: number | null, reps: number, rir: number | null = 2): LoggedSet => ({ kind: "working", weight, reps, rir, completed: true });
let n = 0;
const perf = (dateKey: string, sets: LoggedSet[], extra: Partial<ExercisePerformance> = {}): ExercisePerformance => ({
  sessionId: `s${++n}`, dateKey, isDeload: false, isCalibration: false, sets, ...extra,
});

const BAR = { loadKind: "barbell" as const, lowerBody: true };
const BAR_UP = { loadKind: "barbell" as const, lowerBody: false };
const DBELL = { loadKind: "dumbbell" as const, lowerBody: false };
const PIN = { loadKind: "pin" as const, lowerBody: false };

describe("available loads", () => {
  it("rounds barbell loads to 20 kg bar + 2.5 kg steps", () => {
    expect(roundLoad("barbell", 76.5)).toBe(77.5);
    expect(roundLoad("barbell", 58.5, "down")).toBe(57.5);
    expect(roundLoad("barbell", 10)).toBe(20);
    expect(nextLoad("barbell", 85, 2.5)).toBe(87.5);
  });
  it("uses only dumbbells that exist (no 27.5)", () => {
    expect(nextLoad("dumbbell", 25)).toBe(30);
    expect(roundLoad("dumbbell", 27.4)).toBe(25);
    expect(roundLoad("dumbbell", 27.6)).toBe(30);
    expect(backoffLoad("dumbbell", 30)).toBe(25);
    expect(backoffLoad("dumbbell", 25)).toBe(22.5);
  });
  it("back-offs are ~10% lighter and exist", () => {
    expect(backoffLoad("barbell", 85)).toBe(77.5);
    expect(backoffLoad("barbell", 100)).toBe(90);
    expect(backoffLoad("smith", 25)).toBe(22.5);
    const b = backoffLoad("barbell", 67.5)!;
    expect((b - 20) % 2.5).toBe(0);
  });
  it("pins: never invents the next pin", () => {
    expect(nextLoad("pin", 21.25)).toBeNull();
    expect(nextLoad("pin", 80, 5)).toBe(85);
  });
  it("reduces 5–10% to an existing load", () => {
    expect(reduceLoad("barbell", 85)).toBe(80);
    expect(reduceLoad("barbell", 65)).toBe(60);
    expect(reduceLoad("dumbbell", 25)).toBe(22.5);
  });
});

describe("prescription", () => {
  it("normal week: top set + 2 back-offs at the programme loads", () => {
    const rx = prescribe(peOf("back-squat"), { loadKind: "barbell", isCalibration: false, isDeload: false });
    expect(rx.sets.map((s) => s.kind)).toEqual(["top", "backoff", "backoff"]);
    expect(rx.sets[0]).toMatchObject({ targetWeight: 85, repMin: 4, repMax: 6, targetRir: 2 });
    expect(rx.sets[1]).toMatchObject({ targetWeight: 77.5, repMin: 6, repMax: 8 });
  });
  it("calibration week: RIR 3 everywhere and only one back-off", () => {
    const rx = prescribe(peOf("back-squat"), { loadKind: "barbell", isCalibration: true, isDeload: false });
    expect(rx.sets.map((s) => s.kind)).toEqual(["top", "backoff"]);
    expect(rx.sets.every((s) => s.targetRir === 3)).toBe(true);
    const acc = prescribe(peOf("leg-extension"), { loadKind: "pin", isCalibration: true, isDeload: false });
    expect(acc.sets).toHaveLength(3);
    expect(acc.sets.every((s) => s.targetRir === 3)).toBe(true);
  });
  it("deload week: ~90% of the last top set at the bottom of the range, 1 back-off; accessories half the sets", () => {
    const rx = prescribe(peOf("back-squat"), { loadKind: "barbell", isCalibration: false, isDeload: true, lastTopLoad: 90 });
    expect(rx.sets).toHaveLength(2);
    expect(rx.sets[0]).toMatchObject({ kind: "top", targetWeight: 80, repMin: 4, repMax: 4, targetRir: 3 });
    expect(rx.sets[1].kind).toBe("backoff");
    expect(rx.rirLabel).toBe("3–4");
    const acc = prescribe(peOf("seated-calf-raise"), { loadKind: "pin", isCalibration: false, isDeload: true });
    expect(acc.sets).toHaveLength(2);
    expect(prescribe(peOf("cable-fly"), { loadKind: "pin", isCalibration: false, isDeload: true }).sets).toHaveLength(2);
  });
  it("null start weight = calibrate text, no number", () => {
    const rx = prescribe(peOf("barbell-rdl"), { loadKind: "barbell", isCalibration: false, isDeload: false });
    expect(rx.calibrate).toBe(true);
    expect(rx.note).toBe(CALIBRATE_TEXT);
    expect(rx.sets[0].targetWeight).toBeNull();
  });
  it("progression none: no load suggestions", () => {
    const rx = prescribe(peOf("reverse-crunch"), { loadKind: "bodyweight", isCalibration: false, isDeload: false });
    expect(rx.calibrate).toBe(false);
    expect(rx.sets.every((s) => s.targetWeight === null)).toBe(true);
  });
});

describe("main lifts (top set)", () => {
  const squat = peOf("back-squat"); // 4–6, start 85, +2.5

  it("top of range at 2+ RIR -> increase by the increment", () => {
    const d = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 6, 2)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBe(87.5);
    expect(d.persist).toBe(true);
    expect(d.reason).toMatch(/top of the 4–6 range/);
  });
  it("top of range but under 2 RIR -> hold", () => {
    const d = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 6, 1)])])!;
    expect(d.kind).toBe("hold");
    expect(d.persist).toBe(false);
  });
  it("in range, not at the top -> hold the weight, beat reps", () => {
    const d = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 5, 2)])])!;
    expect(d.kind).toBe("hold");
    expect(d.toWeight).toBe(85);
    expect(d.reason).toMatch(/beat the reps/);
  });
  it("below range once -> repeat; twice at the same load -> reduce 5–10%", () => {
    const once = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 3, 2)]), perf("2026-12-03", [top(85, 5, 2)])])!;
    expect(once.kind).toBe("hold");
    expect(once.reason).toMatch(/Repeat/);
    const twice = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 3, 2)]), perf("2026-12-03", [top(85, 3, 2)])])!;
    expect(twice.kind).toBe("reduce");
    expect(twice.toWeight).toBe(80);
    expect(twice.toWeight! / 85).toBeGreaterThanOrEqual(0.9);
  });
  it("a barbell grind (<1 RIR) counts as a failed attempt", () => {
    const d = evaluate(squat, BAR, [perf("2026-12-10", [top(85, 5, 0)]), perf("2026-12-03", [top(85, 5, 0)])])!;
    expect(d.kind).toBe("reduce");
  });
  it("deload sessions never drive progression", () => {
    expect(evaluate(squat, BAR, [perf("2026-12-10", [top(85, 6, 3)], { isDeload: true })])).toBeNull();
  });
  it("calibration: null start weight -> info recommendation with the calibrated load", () => {
    const rdl = peOf("barbell-rdl");
    const d = evaluate(rdl, BAR, [perf("2026-12-07", [top(75, 6, 3)], { isCalibration: true })])!;
    expect(d.kind).toBe("info");
    expect(d.toWeight).toBe(75);
    expect(d.persist).toBe(true);
  });
  it("rate cap: upper-body main lift cannot rise more than 5 kg in 4 weeks", () => {
    const row = peOf("barbell-row"); // 4–6, 65, +2.5
    const hist = [perf("2026-12-28", [top(70, 6, 2)]), perf("2026-12-14", [top(67.5, 6, 2)]), perf("2026-12-07", [top(65, 6, 2)])];
    const d = evaluate({ ...row, startWeight: 70 }, BAR_UP, hist)!;
    expect(d.kind).toBe("hold");
    expect(d.reason).toMatch(/rate cap/);
    // Outside the 4-week window the cap no longer applies.
    const old = [perf("2027-01-20", [top(70, 6, 2)]), perf("2026-12-07", [top(65, 6, 2)])];
    expect(evaluate({ ...row, startWeight: 70 }, BAR_UP, old)!.kind).toBe("increase");
  });
  it("rate cap: lower body allows up to 10 kg in 4 weeks", () => {
    const hist = [perf("2026-12-28", [top(92.5, 6, 2)]), perf("2026-12-07", [top(85, 6, 2)])];
    const d = evaluate({ ...squat, startWeight: 92.5 }, BAR, hist)!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBe(95);
    const capped = evaluate({ ...squat, startWeight: 95 }, BAR, [perf("2026-12-30", [top(95, 6, 2)]), ...hist])!;
    expect(capped.kind).toBe("hold");
  });
  it("pin main lift (lat pulldown): suggests the next pin without inventing a number", () => {
    const lat = peOf("lat-pulldown");
    const d = evaluate(lat, PIN, [perf("2026-12-10", [top(80, 8, 2)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBeNull();
    expect(d.reason).toMatch(/one pin/);
  });
});

describe("incline DB press: the 25 -> 30 gap", () => {
  const incline = peOf("incline-db-press"); // 6–10 at 25
  it("stays at 25 until 25 × 10 at 2+ RIR", () => {
    expect(evaluate(incline, DBELL, [perf("2026-12-10", [top(25, 9, 2)])])!.kind).toBe("hold");
  });
  it("25 × 10 -> 30 (never 27.5)", () => {
    const d = evaluate(incline, DBELL, [perf("2026-12-10", [top(25, 10, 2)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBe(30);
  });
  it("dumbbell accessories near the gap need 2+ reps past the top of the range", () => {
    const hammer = { ...peOf("hammer-curl"), startWeight: 25 }; // 2 × 8–12
    const atTop = evaluate(hammer, DBELL, [perf("2026-12-10", [work(25, 12), work(25, 12)])])!;
    expect(atTop.kind).toBe("hold");
    expect(atTop.reason).toMatch(/14\+/);
    const past = evaluate(hammer, DBELL, [perf("2026-12-10", [work(25, 14), work(25, 14)])])!;
    expect(past.kind).toBe("increase");
    expect(past.toWeight).toBe(30);
    // Small gaps (2.5 kg) need only the top of the range.
    const small = evaluate({ ...hammer, startWeight: 15 }, DBELL, [perf("2026-12-10", [work(15, 12), work(15, 12)])])!;
    expect(small.toWeight).toBe(17.5);
  });
});

describe("accessories (double progression)", () => {
  const ext = peOf("leg-extension"); // 3 × 10–15 @1.5, 102.5
  it("all sets at the top of the range -> next load", () => {
    const d = evaluate({ ...ext, increment: 5 }, PIN, [perf("2026-12-10", [work(102.5, 15, 2), work(102.5, 15, 2), work(102.5, 15, 1)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBe(107.5);
  });
  it("not every set at the top -> hold", () => {
    const d = evaluate(ext, PIN, [perf("2026-12-10", [work(102.5, 15), work(102.5, 14), work(102.5, 12)])])!;
    expect(d.kind).toBe("hold");
    expect(d.persist).toBe(false);
  });
  it("fewer sets than prescribed -> hold", () => {
    expect(evaluate(ext, PIN, [perf("2026-12-10", [work(102.5, 15), work(102.5, 15)])])!.kind).toBe("hold");
  });
  it("pins with no increment: 'next pin' without a number", () => {
    const d = evaluate(ext, PIN, [perf("2026-12-10", [work(102.5, 15, 2), work(102.5, 15, 2), work(102.5, 15, 2)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBeNull();
  });
});

describe("assisted progression", () => {
  const pull = { ...peOf("assisted-pull-up"), startWeight: 40 }; // 3 × 6–10
  it("progresses by reducing assistance (lower = harder)", () => {
    const d = evaluate({ ...pull, increment: 5 }, PIN, [perf("2026-12-10", [work(40, 10), work(40, 10), work(40, 10)])])!;
    expect(d.kind).toBe("increase");
    expect(d.toWeight).toBe(35);
    expect(d.reason).toMatch(/LESS assistance/);
  });
  it("without a known pin step it says 'one pin less' and keeps the number open", () => {
    const d = evaluate(pull, PIN, [perf("2026-12-10", [work(40, 10), work(40, 10), work(40, 10)])])!;
    expect(d.toWeight).toBeNull();
  });
  it("calibrates the assistance when no start value exists", () => {
    const d = evaluate(peOf("assisted-pull-up"), PIN, [perf("2026-12-10", [work(45, 8), work(45, 7), work(45, 6)])])!;
    expect(d.kind).toBe("info");
    expect(d.toWeight).toBe(45);
  });
  it("struggling twice -> more assistance", () => {
    const d = evaluate({ ...pull, increment: 5 }, PIN, [perf("2026-12-10", [work(40, 4)]), perf("2026-12-03", [work(40, 5)])])!;
    expect(d.kind).toBe("reduce");
    expect(d.toWeight).toBe(45);
  });
});

describe("none progression", () => {
  it("returns nothing", () => {
    expect(evaluate(peOf("reverse-crunch"), { loadKind: "bodyweight", lowerBody: false }, [perf("2026-12-10", [work(null, 15)])])).toBeNull();
  });
});

describe("prescriptionSummary", () => {
  it("shows the full back-off count in a normal week", () => {
    const pe = { ...peOf("back-squat"), backoffSets: 2 };
    expect(prescriptionSummary(pe, { isCalibration: false, isDeload: false })).toBe(`1 × ${pe.repMin}–${pe.repMax} + 2 back-off`);
  });
  it("shows one back-off in a calibration week, like the workout prescribes", () => {
    const pe = { ...peOf("back-squat"), backoffSets: 2 };
    expect(prescriptionSummary(pe, { isCalibration: true, isDeload: false })).toBe(`1 × ${pe.repMin}–${pe.repMax} + 1 back-off`);
  });
  it("halves accessory sets in a deload week", () => {
    const pe = { ...peOf("cable-lateral-raise"), sets: 4 };
    expect(prescriptionSummary(pe, { isCalibration: false, isDeload: false })).toBe(`4 × ${pe.repMin}–${pe.repMax}`);
    expect(prescriptionSummary(pe, { isCalibration: false, isDeload: true })).toBe(`2 × ${pe.repMin}–${pe.repMax}`);
  });
});
