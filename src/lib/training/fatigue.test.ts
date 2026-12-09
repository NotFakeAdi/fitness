import { describe, expect, it } from "vitest";
import { checkEarlyDeload } from "./fatigue";
import type { ExercisePerformance } from "./progression";

let n = 0;
const p = (dateKey: string, weight: number, reps: number, rir: number | null): ExercisePerformance => ({
  sessionId: `s${++n}`, dateKey, isDeload: false, isCalibration: false,
  sets: [{ kind: "top", weight, reps, rir, completed: true }],
});

const today = "2026-12-24";

describe("early-deload check", () => {
  it("says 'not enough data' with no data", () => {
    const r = checkEarlyDeload({ today, mainLifts: [], checkins: [], bodyweights: [] });
    expect(r.status).toBe("insufficient");
    expect(r.message).toMatch(/Not enough data/);
    expect(r.signals.every((s) => s.weeks[0] === null && s.weeks[1] === null)).toBe(true);
  });

  it("warns when 2 signals persist for 2 consecutive weeks", () => {
    // Squat and bench: reps falling at the same load, 3 weeks running.
    const lifts = [
      { exerciseId: "a", name: "Squat", history: [p("2026-12-22", 85, 3, 1), p("2026-12-15", 85, 4, 2), p("2026-12-08", 85, 6, 3)] },
      { exerciseId: "b", name: "Row", history: [p("2026-12-21", 65, 3, 1), p("2026-12-14", 65, 4, 2), p("2026-12-07", 65, 6, 3)] },
    ];
    const r = checkEarlyDeload({ today, mainLifts: lifts, checkins: [], bodyweights: [] });
    expect(r.status).toBe("warning");
    expect(r.persistent).toEqual(expect.arrayContaining(["reps", "effort"]));
  });

  it("one bad week is 'watch', not a warning", () => {
    const lifts = [
      { exerciseId: "a", name: "Squat", history: [p("2026-12-22", 85, 3, 2), p("2026-12-15", 85, 6, 2), p("2026-12-08", 85, 5, 2)] },
      { exerciseId: "b", name: "Row", history: [p("2026-12-21", 65, 3, 2), p("2026-12-14", 65, 6, 2), p("2026-12-07", 65, 5, 2)] },
    ];
    const checkins = ["2026-12-20", "2026-12-21", "2026-12-12", "2026-12-13"].map((d) => ({ dateKey: d, energy: d >= "2026-12-18" ? 2 : 4, sleepQuality: 4 }));
    const r = checkEarlyDeload({ today, mainLifts: lifts, checkins, bodyweights: [] });
    expect(r.status).toBe("watch");
  });

  it("uses check-ins and weekly bodyweight averages", () => {
    const checkins = ["2026-12-11", "2026-12-12", "2026-12-20", "2026-12-21"].map((d) => ({ dateKey: d, energy: 2, sleepQuality: 2 }));
    const bodyweights = [
      { dateKey: "2026-12-04", weightKg: 80 }, { dateKey: "2026-12-05", weightKg: 80 },
      { dateKey: "2026-12-12", weightKg: 79 }, { dateKey: "2026-12-13", weightKg: 79 },
      { dateKey: "2026-12-20", weightKg: 78 }, { dateKey: "2026-12-21", weightKg: 78 },
    ];
    const r = checkEarlyDeload({ today, mainLifts: [], checkins, bodyweights });
    expect(r.status).toBe("warning");
    expect(r.persistent).toEqual(expect.arrayContaining(["recovery", "weight"]));
  });
});
