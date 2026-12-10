import { describe, expect, it } from "vitest";
import { dateKeyOf } from "../time";
import type { CardioEntry, CheckIn, FoodEntry, WorkoutSession, WorkoutSet } from "../types";
import { ewma, linearRegression, mean, pctChange } from "./stats";
import { addMonths, eachWeek, previousRange, rangeDays, resolveRange } from "./range";
import { zonedToIso, wallTime } from "./tz";
import {
  dailyWeights, goalProgress, isFastLoss, rateBetween, rateOfChange, rollingAverage, weeklyAverages, weighInDaysThisWeek, weightTrend,
} from "./bodyweight";
import { comparePeriods, detectPrs, performedSets, personalRecords, sessionHistory, weeklyMuscleSets, weeklyVolume } from "./strength";
import { isLegDay, minutesByType, nextProgramDay, weeklyCardio } from "./cardio";
import { checkInAverages, checkInFor } from "./recovery";
import { aggregateDays, dayWorkoutStatus, hasActivity, monthGrid } from "./calendar";
import { buildTimeline } from "./timeline";
import { buildReport, type NutrientSumLike } from "./report";

const TZ = "Asia/Kolkata";
const base = { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", deletedAt: null as string | null, rev: 1 };

describe("stats", () => {
  it("mean / pctChange handle empty and zero", () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 3])).toBe(2);
    expect(pctChange(0, 5)).toBeNull();
    expect(pctChange(100, 99)).toBeCloseTo(-1);
  });
  it("linear regression slope", () => {
    const reg = linearRegression([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])!;
    expect(reg.slope).toBeCloseTo(2);
    expect(reg.intercept).toBeCloseTo(1);
    expect(reg.r2).toBeCloseTo(1);
    expect(linearRegression([{ x: 1, y: 1 }])).toBeNull();
    expect(linearRegression([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toBeNull();
  });
  it("ewma starts at the first value", () => {
    expect(ewma([10, 20], 0.5)).toEqual([10, 15]);
  });
});

describe("ranges and timezones", () => {
  it("presets and previous period", () => {
    const r = resolveRange("4w", "2026-12-10");
    expect(rangeDays(r)).toBe(28);
    expect(previousRange(r)).toEqual({ start: "2026-10-16", end: "2026-11-12" });
    expect(resolveRange("all", "2026-12-10", { earliest: "2026-01-05" }).start).toBe("2026-01-05");
    expect(resolveRange("custom", "2026-12-10", { custom: { start: "2026-12-05", end: "2026-12-01" } })).toEqual({ start: "2026-12-01", end: "2026-12-05" });
  });
  it("addMonths clamps the day", () => {
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });
  it("eachWeek returns Monday starts", () => {
    expect(eachWeek({ start: "2026-12-02", end: "2026-12-15" })).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
  });
  it("converts wall-clock time in Asia/Kolkata to UTC and back", () => {
    expect(zonedToIso("2026-12-10", "07:30", TZ)).toBe("2026-12-10T02:00:00.000Z");
    expect(zonedToIso("2026-12-10", "03:00", TZ)).toBe("2026-12-09T21:30:00.000Z");
    expect(wallTime("2026-12-09T21:30:00.000Z", TZ)).toBe("03:00");
  });
});

describe("bodyweight", () => {
  it("weekly averages split at the Monday boundary in Asia/Kolkata, not UTC", () => {
    // Sunday 23:30 IST = Sunday 18:00 UTC; Monday 00:30 IST = Sunday 19:00 UTC (same UTC day!).
    const sunLate = "2026-12-06T18:00:00.000Z";
    const monEarly = "2026-12-06T19:00:00.000Z";
    const entries = [
      { measuredAt: "2026-12-05T01:30:00.000Z", weightKg: 80 }, // Sat 07:00 IST
      { measuredAt: sunLate, weightKg: 82 },
      { measuredAt: monEarly, weightKg: 79 },
      { measuredAt: "2026-12-08T01:30:00.000Z", weightKg: 78 }, // Tue
    ].map((e) => ({ ...e, dateKey: dateKeyOf(e.measuredAt, TZ) }));
    expect(entries.map((e) => e.dateKey)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]);
    const w = weeklyAverages(entries);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatchObject({ weekStart: "2026-11-30", avgKg: 81, days: 2 });
    expect(w[1]).toMatchObject({ weekStart: "2026-12-07", avgKg: 78.5, days: 2 });
    // In UTC both late entries would fall on Sunday the 6th, i.e. one week.
    const utc = weeklyAverages(entries.map((e) => ({ ...e, dateKey: dateKeyOf(e.measuredAt, "UTC") })));
    expect(utc.find((x) => x.weekStart === "2026-11-30")!.days).toBe(2);
    expect(utc.find((x) => x.weekStart === "2026-11-30")!.count).toBe(3);
  });

  it("several weigh-ins on one day count once in the weekly mean; deleted entries are ignored", () => {
    const w = weeklyAverages([
      { dateKey: "2026-12-07", measuredAt: "", weightKg: 80 },
      { dateKey: "2026-12-07", measuredAt: "", weightKg: 82 },
      { dateKey: "2026-12-08", measuredAt: "", weightKg: 78 },
      { dateKey: "2026-12-09", measuredAt: "", weightKg: 50, deletedAt: "x" },
    ]);
    expect(w[0].avgKg).toBe(79.5); // (81 + 78) / 2
    expect(w[0].count).toBe(3);
  });

  it("rate of change in kg and % per week from weekly averages, across gaps", () => {
    const weekly = [
      { weekStart: "2026-11-16", avgKg: 100, days: 3, count: 3 },
      { weekStart: "2026-11-30", avgKg: 98, days: 3, count: 3 }, // two weeks later
    ];
    const r = rateOfChange(weekly)!;
    expect(r.weeks).toBe(2);
    expect(r.kgPerWeek).toBeCloseTo(-1);
    expect(r.pctPerWeek).toBeCloseTo(-1);
    expect(isFastLoss(r)).toBe(false);
    const fast = rateBetween({ weekStart: "2026-11-23", avgKg: 90, days: 3, count: 3 }, { weekStart: "2026-11-30", avgKg: 88.8, days: 3, count: 3 })!;
    expect(fast.pctPerWeek).toBeCloseTo(-1.333, 2);
    expect(isFastLoss(fast)).toBe(true);
    expect(rateOfChange([weekly[0]])).toBeNull();
    // Too far apart (beyond the max lookback) -> no rate rather than a misleading one.
    expect(rateOfChange([{ weekStart: "2026-09-07", avgKg: 100, days: 1, count: 1 }, weekly[1]])).toBeNull();
  });

  it("trend slope per week and rolling 7-day average", () => {
    const daily = dailyWeights([0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ dateKey: `2026-12-0${i + 1}`.replace(/-0(\d\d)$/, "-$1"), measuredAt: "", weightKg: 90 - i * 0.1 })));
    const t = weightTrend(daily)!;
    expect(t.kgPerWeek).toBeCloseTo(-0.7);
    expect(t.at(daily[0].dateKey)).toBeCloseTo(90);
    const roll = rollingAverage(daily, 7);
    expect(roll[0].n).toBe(1);
    expect(roll[7].n).toBe(7);
    expect(roll[7].avgKg).toBeCloseTo((89.9 + 89.8 + 89.7 + 89.6 + 89.5 + 89.4 + 89.3) / 7);
  });

  it("counts distinct weigh-in days in the current week", () => {
    const e = [
      { dateKey: "2026-12-07", measuredAt: "", weightKg: 80 },
      { dateKey: "2026-12-07", measuredAt: "", weightKg: 80 },
      { dateKey: "2026-12-09", measuredAt: "", weightKg: 80 },
      { dateKey: "2026-12-06", measuredAt: "", weightKg: 80 },
    ];
    expect(weighInDaysThisWeek(e, "2026-12-10")).toBe(2);
  });

  it("goal progress", () => {
    const g = goalProgress(90, 86, 80, -0.5);
    expect(g.fraction).toBeCloseTo(0.4);
    expect(g.remainingKg).toBe(-6);
    expect(g.etaWeeks).toBe(12);
    expect(goalProgress(90, 91, 80, 0.2).etaWeeks).toBeNull();
  });
});

// ------------------------------------------------------------------ strength fixtures

function session(id: string, dateKey: string, status: WorkoutSession["status"] = "completed", extra: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    ...base, id, dateKey, status, programId: null, programDayId: null, programDayOrder: null, name: id, programWeek: null,
    isCalibration: false, isDeload: false, startedAt: `${dateKey}T05:00:00.000Z`, endedAt: `${dateKey}T06:00:00.000Z`,
    activeMs: 0, pausedMs: 0, interruptedMs: 0, segmentStartedAt: null, lastSeenAt: null, currentExerciseId: null,
    restTimer: null, notes: "", safetyAck: true, stoppedForSafety: false, ...extra,
  };
}
let setN = 0;
function set(sessionId: string, exerciseId: string, weight: number | null, reps: number | null, extra: Partial<WorkoutSet> = {}): WorkoutSet {
  setN++;
  return {
    ...base, id: `s${setN}`, sessionId, workoutExerciseId: "we", exerciseId, order: setN, kind: "working",
    targetWeight: null, targetRepMin: null, targetRepMax: null, targetRir: null, weight, reps, rir: 2,
    completedAt: `2026-12-01T05:${String(setN % 60).padStart(2, "0")}:00.000Z`, isPr: false, ...extra,
  };
}

describe("strength", () => {
  const sessions = [
    session("a", "2026-11-02"),
    session("b", "2026-11-09"),
    session("c", "2026-11-16", "abandoned"),
    session("d", "2026-11-23"),
  ];
  const sets = [
    set("a", "bench", 20, 5, { kind: "warmup" }),
    set("a", "bench", 100, 5),
    set("a", "bench", 90, 8),
    set("b", "bench", 100, 6),
    set("b", "bench", 105, 3),
    set("c", "bench", 120, 5), // abandoned session
    set("d", "bench", 105, 5),
    set("d", "bench", 100, 8, { completedAt: null }), // never completed
    set("d", "row", 80, 10),
  ];

  it("e1RM (Epley) and excluded sets", () => {
    const p = performedSets(sets, sessions, { exerciseId: "bench" });
    expect(p.map((x) => x.weight)).toEqual([100, 90, 100, 105, 105]);
    expect(p[0].e1rm).toBeCloseTo(100 * (1 + 5 / 30));
    const withIncomplete = performedSets(sets, sessions, { exerciseId: "bench", includeIncomplete: true });
    expect(withIncomplete.some((x) => x.weight === 120)).toBe(true);
  });

  it("per-session top set, best e1RM and volume", () => {
    const h = sessionHistory(performedSets(sets, sessions, { exerciseId: "bench" }));
    expect(h.map((x) => x.dateKey)).toEqual(["2026-11-02", "2026-11-09", "2026-11-23"]);
    expect(h[0].topSet).toEqual({ weight: 100, reps: 5 });
    expect(h[0].bestE1rm).toBeCloseTo(100 * (1 + 5 / 30)); // 116.7 beats 90 x 8 = 114
    expect(h[0].volumeKg).toBe(100 * 5 + 90 * 8);
    expect(h[1].topSet).toEqual({ weight: 105, reps: 3 });
  });

  it("personal records and PR detection", () => {
    const p = performedSets(sets, sessions, { exerciseId: "bench" });
    const prs = personalRecords(p);
    expect(prs.heaviest).toMatchObject({ weight: 105, reps: 5, dateKey: "2026-11-23" });
    expect(prs.bestE1rm!.e1rm).toBeCloseTo(105 * (1 + 5 / 30));
    expect(prs.bestRepsAtWeight.map((r) => [r.weight, r.reps])).toEqual([[105, 5], [100, 6], [90, 8]]);
    const ev = detectPrs(p);
    expect(ev.filter((e) => e.kind === "heaviest").map((e) => e.set.dateKey)).toEqual(["2026-11-09"]);
    expect(ev.filter((e) => e.kind === "reps").map((e) => [e.set.weight, e.set.reps])).toEqual([[100, 6], [105, 5]]);
    expect(ev.filter((e) => e.kind === "e1rm").map((e) => e.set.dateKey)).toEqual(["2026-11-09", "2026-11-23"]);
  });

  it("assisted lifts: less assistance is the record and no e1RM", () => {
    const s = [session("x", "2026-11-01"), session("y", "2026-11-08")];
    const st = [set("x", "pullup", 30, 8), set("y", "pullup", 20, 8)];
    const p = performedSets(st, s, { exerciseId: "pullup", loadType: "assisted" });
    expect(p.every((x) => x.e1rm === null)).toBe(true);
    expect(personalRecords(p, "assisted").heaviest!.weight).toBe(20);
    expect(sessionHistory(p, "assisted")[0].volumeKg).toBeNull();
  });

  it("period comparison of best e1RM", () => {
    const h = sessionHistory(performedSets(sets, sessions, { exerciseId: "bench" }));
    const c = comparePeriods(h, { start: "2026-11-16", end: "2026-11-29" }, { start: "2026-11-02", end: "2026-11-15" }, (x) => x.bestE1rm);
    expect(c.current).toBeCloseTo(122.5);
    expect(c.previous).toBeCloseTo(120); // 100 x 6
    expect(c.changePct).toBeCloseTo(2.083, 2);
    const none = comparePeriods(h, { start: "2027-01-01", end: "2027-01-07" }, { start: "2026-11-02", end: "2026-11-15" }, (x) => x.bestE1rm);
    expect(none.current).toBeNull();
    expect(none.change).toBeNull();
  });

  it("weekly volume and sets per muscle", () => {
    const p = performedSets(sets, sessions);
    const v = weeklyVolume(p);
    expect(v.map((x) => x.weekStart)).toEqual(["2026-11-02", "2026-11-09", "2026-11-23"]);
    expect(v[2].volumeKg).toBe(105 * 5 + 80 * 10);
    const m = weeklyMuscleSets(p, new Map([["bench", { primaryMuscles: ["chest", "triceps"] }]]) as never);
    expect(m[2].counts.chest).toBe(1);
    expect(m[2].unmapped).toBe(1);
  });
});

describe("cardio", () => {
  const c = (dateKey: string, type: CardioEntry["type"], durationMin: number, deletedAt: string | null = null) => ({ dateKey, type, durationMin, deletedAt });
  it("weekly minutes and by type", () => {
    const xs = [c("2026-12-07", "incline walk", 30), c("2026-12-08", "elliptical", 25), c("2026-12-13", "incline walk", 40), c("2026-12-14", "walk", 60), c("2026-12-14", "run", 99, "x")];
    const w = weeklyCardio(xs);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatchObject({ weekStart: "2026-12-07", minutes: 95, sessions: 3 });
    expect(w[0].byType["incline walk"]).toBe(70);
    expect(minutesByType(xs)[0]).toEqual({ type: "incline walk", minutes: 70, sessions: 2 });
  });
  it("next programme day and leg-day detection", () => {
    const program = { days: [0, 1, 2, 3].map((order) => ({ id: `d${order}`, order, name: ["Push 1", "Pull 1", "Legs A", "Active rest"][order], focus: "", kind: "lift" as const, exercises: [], notes: "" })) };
    expect(nextProgramDay(program, [])!.name).toBe("Push 1");
    const ss = [session("a", "2026-12-01", "completed", { programDayOrder: 0 }), session("b", "2026-12-02", "completed", { programDayOrder: 1 }), session("c", "2026-12-03", "abandoned", { programDayOrder: 2 })];
    const next = nextProgramDay(program, ss);
    expect(next!.name).toBe("Legs A");
    expect(isLegDay(next)).toBe(true);
    expect(nextProgramDay(program, [session("z", "2026-12-04", "completed", { programDayOrder: 3 })])!.name).toBe("Push 1");
  });
});

describe("recovery", () => {
  const ci = (dateKey: string, sleepHours: number | null, readiness: number | null, updatedAt = base.updatedAt): CheckIn => ({
    ...base, id: dateKey + updatedAt, dateKey, sleepHours, sleepQuality: null, energy: 3, soreness: null, readiness, notes: "", updatedAt,
  });
  it("averages only over check-ins that report each metric", () => {
    const a = checkInAverages([ci("2026-12-08", 7, null), ci("2026-12-09", 6, 4), ci("2026-12-20", 1, 1)], { start: "2026-12-07", end: "2026-12-13" });
    expect(a.days).toBe(2);
    expect(a.values.sleepHours).toBe(6.5);
    expect(a.values.readiness).toBe(4);
    expect(a.counts.readiness).toBe(1);
    expect(a.values.soreness).toBeNull();
  });
  it("one check-in per day: picks the latest", () => {
    const x = checkInFor([ci("2026-12-08", 7, 3, "2026-12-08T01:00:00Z"), ci("2026-12-08", 8, 3, "2026-12-08T09:00:00Z")], "2026-12-08");
    expect(x!.sleepHours).toBe(8);
  });
});

describe("calendar", () => {
  it("aggregates markers per day and ignores scheduled / deleted records", () => {
    const m = aggregateDays({
      sessions: [session("a", "2026-12-01"), session("b", "2026-12-01", "abandoned"), session("c", "2026-12-02", "scheduled")],
      foodEntries: [{ id: "f1", dateKey: "2026-12-01" }, { id: "f2", dateKey: "2026-12-01" }, { id: "f3", dateKey: "2026-12-03", deletedAt: "x" }],
      bodyweights: [{ id: "b", dateKey: "2026-12-02", weightKg: 80 }],
      cardio: [{ id: "c1", dateKey: "2026-12-01", durationMin: 30, type: "incline walk" }, { id: "c2", dateKey: "2026-12-01", durationMin: 15, type: "walk" }],
      checkins: [{ id: "k", dateKey: "2026-12-04" }],
    });
    const d1 = m.get("2026-12-01")!;
    expect(d1.workouts).toHaveLength(2);
    expect(d1.foodEntries).toBe(2);
    expect(d1.cardioMin).toBe(45);
    expect(dayWorkoutStatus(d1)).toBe("completed");
    expect(m.get("2026-12-02")!.workouts).toHaveLength(0);
    expect(m.get("2026-12-02")!.weighIns).toBe(1);
    expect(m.has("2026-12-03")).toBe(false);
    expect(m.get("2026-12-04")!.checkIn).toBe(true);
    expect(hasActivity(m.get("2026-12-04")!)).toBe(true);
  });
  it("month grid is Monday-first and covers the month", () => {
    const g = monthGrid("2026-12-17");
    expect(g[0][0]).toBe("2026-11-30");
    expect(g.flat()).toContain("2026-12-31");
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g).toHaveLength(5);
  });
});

describe("timeline", () => {
  it("groups food per day and sorts newest first", () => {
    const fe = (id: string, dateKey: string, loggedAt: string) => ({ ...base, id, dateKey, loggedAt }) as unknown as FoodEntry;
    const items = buildTimeline({
      sessions: [session("a", "2026-12-01")],
      foodEntries: [fe("1", "2026-12-02", "2026-12-02T03:00:00Z"), fe("2", "2026-12-02", "2026-12-02T09:00:00Z")],
    });
    expect(items.map((i) => i.kind)).toEqual(["food", "workout"]);
    expect(items[0].kind === "food" && items[0].entries.length).toBe(2);
    expect(buildTimeline({ sessions: [session("a", "2026-12-01")] }, new Set(["food"]))).toHaveLength(0);
  });
});

describe("report", () => {
  // Fake summer: each entry carries kcal/protein in its quantity field for the test.
  const sumNutrients = (entries: FoodEntry[]): NutrientSumLike => {
    const live = entries.filter((e) => !e.deletedAt);
    const kcal = live.filter((e) => e.unit === "g");
    return {
      totals: { calories: kcal.length ? kcal.reduce((s, e) => s + e.quantity, 0) : null, protein: live.length ? live.length * 50 : null, carbs: null, fat: null, fiber: null },
      unknown: { calories: live.length - kcal.length, protein: 0, carbs: live.length, fat: live.length, fiber: live.length },
      count: live.length,
    };
  };
  const food = (dateKey: string, kcal: number | null): FoodEntry =>
    ({ ...base, id: dateKey + kcal, dateKey, loggedAt: `${dateKey}T05:00:00Z`, quantity: kcal ?? 0, unit: kcal === null ? "piece" : "g" }) as unknown as FoodEntry;

  const week = { start: "2026-11-30", end: "2026-12-06" };
  const sessions = [
    session("m", "2026-11-30"), session("t", "2026-12-01"), session("w", "2026-12-02", "abandoned"), session("th", "2026-12-03"),
    session("p1", "2026-11-23"),
  ];
  const sets = [set("p1", "back-squat", 100, 5), set("m", "back-squat", 100, 5), set("th", "back-squat", 105, 5), set("t", "incline-db-press", 25, 8)];
  const input = {
    range: week,
    today: "2026-12-10",
    sessions,
    sets,
    exercises: new Map([["back-squat", { name: "Back squat", loadType: "weight" as const, primaryMuscles: ["quads" as const] }]]),
    bodyweights: [
      { dateKey: "2026-11-24", measuredAt: "", weightKg: 90 },
      { dateKey: "2026-11-26", measuredAt: "", weightKg: 90 },
      { dateKey: "2026-12-01", measuredAt: "", weightKg: 88.8 },
      { dateKey: "2026-12-03", measuredAt: "", weightKg: 88.8 },
    ],
    // Food on 3 of 7 days; one entry has no calories.
    foodEntries: [food("2026-11-30", 2000), food("2026-11-30", 200), food("2026-12-02", 1800), food("2026-12-05", null), food("2026-12-07", 9999)],
    cardio: [
      { ...base, id: "c", dateKey: "2026-12-01", type: "incline walk", durationMin: 40, startedAt: null, sessionId: null, distanceKm: null, inclinePct: null, resistance: null, speedKmh: null, avgHr: null, notes: "" } as CardioEntry,
    ],
    checkins: [] as CheckIn[],
    sumNutrients,
    targets: { calories: null, protein: 200, carbs: null, fat: null, fiber: null },
    phase: "cut" as const,
  };

  it("aggregates a past week with missing days", () => {
    const r = buildReport(input);
    expect(r.daysElapsed).toBe(7);
    expect(r.training).toMatchObject({ completed: 3, abandoned: 1, liftingDays: 3, plannedFull: 6, plannedSoFar: 6 });
    expect(r.training.consistencyPct).toBeCloseTo(50);
    // Nutrition: 3 logged days, averages over logged days only.
    expect(r.nutrition.daysLogged).toBe(3);
    expect(r.nutrition.completeness).toBeCloseTo(3 / 7);
    expect(r.nutrition.avgPerLoggedDay.calories).toBeCloseTo((2200 + 1800) / 2); // the null-calorie day is not a 0
    expect(r.nutrition.unknown.calories).toBe(1);
    expect(r.nutrition.totals.calories).toBe(4000);
    // Bodyweight: one week in range, rate vs the week before.
    expect(r.bodyweight.weekly).toHaveLength(1);
    expect(r.bodyweight.rate!.pctPerWeek).toBeCloseTo(-1.333, 2);
    // Strength: back squat has 2 sessions in the week, incline press has data but unknown exercise name.
    const sq = r.strength.changes.find((c) => c.exerciseId === "back-squat")!;
    expect(sq.sessions).toBe(2);
    expect(sq.change).toBeCloseTo(105 * (1 + 5 / 30) - 100 * (1 + 5 / 30));
    expect(r.strength.noData).toContain("barbell-row");
    // Volume vs previous week.
    expect(r.volume.totalKg).toBe(100 * 5 + 105 * 5 + 25 * 8);
    expect(r.volume.prevTotalKg).toBe(500);
    expect(r.cardio.minutes).toBe(40);
    expect(r.recovery.days).toBe(0);
    const text = r.observations.map((o) => o.text).join("\n");
    expect(text).toMatch(/fell 1\.33%\/week/);
    expect(text).toMatch(/faster than the ~1% guide/);
    expect(text).toMatch(/3 of 6 planned lifting days/);
    expect(text).toMatch(/Food logged on 3 of 7 days/);
    expect(text).toMatch(/below the 200 g target/);
    expect(text).toMatch(/Back squat: top-set e1RM up/);
    expect(text).toMatch(/under your usual 3–5 h/);
    expect(text).not.toMatch(/sleep/i);
  });

  it("observations use the user's weight unit", () => {
    const kg = buildReport(input).observations.map((o) => o.text).join(" | ");
    expect(kg).toMatch(/\(1\.2 kg\/week/);
    expect(kg).toMatch(/e1RM up 5\.8 kg/);
    const lb = buildReport({ ...input, weightUnit: "lb" }).observations.map((o) => o.text).join(" | ");
    expect(lb).toMatch(/\(2\.65 lb\/week/);
    expect(lb).toMatch(/e1RM up 12\.9 lb/);
    expect(lb).not.toMatch(/ kg/);
  });

  it("a period with no data says nothing invented", () => {
    const r = buildReport({ ...input, range: { start: "2025-01-06", end: "2025-01-12" } });
    expect(r.training.completed).toBe(0);
    expect(r.bodyweight.rate).toBeNull();
    expect(r.bodyweight.periodAvg).toBeNull();
    expect(r.nutrition.avgPerLoggedDay.calories).toBeNull();
    expect(r.strength.changes).toHaveLength(0);
    expect(r.observations.some((o) => /Weight/.test(o.text))).toBe(false);
  });

  it("current period counts planned days so far only", () => {
    const r = buildReport({ ...input, range: { start: "2026-12-07", end: "2026-12-13" }, today: "2026-12-09" });
    expect(r.isCurrent).toBe(true);
    expect(r.daysElapsed).toBe(3);
    expect(r.training.plannedSoFar).toBe(3);
    expect(r.nutrition.completeness).toBeCloseTo(1 / 3);
  });
});
