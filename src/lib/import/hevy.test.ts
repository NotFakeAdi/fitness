import { beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { buildSeedExercises } from "@/lib/seed/exercises";
import { defaultSettings } from "@/lib/settings";
import { KG_PER_LB } from "@/lib/units";
import { parseCsv, parseHevyCsv, parseHevyDate, planHevyImport } from "./hevy";

// ------------------------------------------------------------------ sample exports

const HEADER = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"`;
const push = (ex: string, idx: number, type: string, kg: string, reps: string, extra = { notes: "", superset: "", km: "", dur: "", rpe: "" }) =>
  `"Push Day","10 Dec 2024, 18:30","10 Dec 2024, 19:45","Felt strong, slept 8h","${ex}","${extra.superset}","${extra.notes}",${idx},"${type}",${kg},${reps},${extra.km},${extra.dur},${extra.rpe}`;
const none = { notes: "", superset: "", km: "", dur: "", rpe: "" };
const benchNotes = `Paused reps, ""touch and go"" on the last`;

/** kg export: warm-up / normal+RPE / failure / dropset, timed plank, unmatched lift, a run with a multi-line description. */
const KG_CSV = [
  HEADER,
  // Rows deliberately out of set_index order for the bench.
  push("Bench Press (Barbell)", 1, "normal", "100", "5", { ...none, notes: benchNotes, rpe: "8" }),
  push("Bench Press (Barbell)", 0, "warmup", "60", "10", { ...none, notes: benchNotes }),
  push("Bench Press (Barbell)", 2, "failure", "100", "4", { ...none, notes: benchNotes }),
  push("Bench Press (Barbell)", 3, "dropset", "80", "8", { ...none, notes: benchNotes, rpe: "9.5" }),
  push("Lateral Raise (Dumbbell)", 0, "normal", "12.5", "15", { ...none, superset: "0" }),
  push("Plank", 0, "normal", "", "", { ...none, dur: "60" }),
  push("Zercher Squat (Barbell)", 0, "normal", "70", "8"),
  `"Morning Run","11 Dec 2024, 07:00","11 Dec 2024, 07:31","Easy pace,\nfelt ""fine""","Running","","",0,"normal",,,5.2,1860,`,
].join("\r\n") + "\r\n";

/** lbs / miles export with a different column order. */
const LBS_CSV = [
  `"exercise_title","title","start_time","end_time","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe","description","exercise_notes","superset_id"`,
  `"Squat (Barbell)","Leg Day","12 Dec 2024, 17:00","12 Dec 2024, 18:00",0,"normal",225,5,,,,"","",""`,
  `"Squat (Barbell)","Leg Day","12 Dec 2024, 17:00","12 Dec 2024, 18:00",1,"normal",225,5,,,7,"","",""`,
  `"Treadmill","Leg Day","12 Dec 2024, 17:00","12 Dec 2024, 18:00",0,"normal",,,1,600,,"","",""`,
].join("\n");

const TZ = "Europe/London"; // UTC+0 in December, so wall time == UTC

let dbn = 0;
beforeEach(async () => {
  __setDb(new FitnessDB(`test-hevy-${++dbn}`));
  const t = new Date().toISOString();
  await repo.create("settings", { ...defaultSettings(t), timezone: "Asia/Kolkata" });
  await getDb().exercises.bulkAdd(buildSeedExercises(t));
});

const db = () => getDb();
const sessionsBy = async (name: string) => (await db().sessions.toArray()).filter((s) => s.name === name && !s.deletedAt);
async function setsOf(sessionId: string) {
  const wes = (await db().sessionExercises.where("sessionId").equals(sessionId).toArray()).sort((a, b) => a.order - b.order);
  const sets = await db().sets.where("sessionId").equals(sessionId).toArray();
  return wes.map((we) => ({ we, sets: sets.filter((s) => s.workoutExerciseId === we.id).sort((a, b) => a.order - b.order) }));
}

// ------------------------------------------------------------------ pure parts

describe("parseCsv (RFC 4180)", () => {
  it("handles quotes, commas, escaped quotes, CRLF, embedded newlines, a BOM and blank lines", () => {
    const rows = parseCsv(`﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n1,,3`);
    expect(rows).toEqual([["a", "b", "c"], ["x, y", 'say "hi"', "line1\nline2"], ["1", "", "3"]]);
  });
});

describe("parseHevyDate", () => {
  it("reads Hevy's format as wall time in the given timezone", () => {
    expect(parseHevyDate("10 Dec 2024, 18:30", "Europe/London")).toBe("2024-12-10T18:30:00.000Z");
    expect(parseHevyDate("10 Dec 2024, 18:30", "Asia/Kolkata")).toBe("2024-12-10T13:00:00.000Z");
    // Summer time in London (UTC+1).
    expect(parseHevyDate("1 Jul 2024, 09:05", "Europe/London")).toBe("2024-07-01T08:05:00.000Z");
    expect(parseHevyDate("10 Sept 2024, 6:30 pm", "UTC")).toBe("2024-09-10T18:30:00.000Z");
    expect(parseHevyDate("Dec 10, 2024, 6:30 PM", "UTC")).toBe("2024-12-10T18:30:00.000Z");
  });
  it("accepts ISO (offset = absolute, none = wall time) and rejects junk", () => {
    expect(parseHevyDate("2024-12-10T18:30:00Z", "Asia/Kolkata")).toBe("2024-12-10T18:30:00.000Z");
    expect(parseHevyDate("2024-12-10T18:30:00+05:30", "UTC")).toBe("2024-12-10T13:00:00.000Z");
    expect(parseHevyDate("2024-12-10 18:30:00", "Asia/Kolkata")).toBe("2024-12-10T13:00:00.000Z");
    expect(parseHevyDate("", "UTC")).toBeNull();
    expect(parseHevyDate("yesterday", "UTC")).toBeNull();
    expect(parseHevyDate("32 Dec 2024, 18:30", "UTC")).toBeNull();
  });
});

describe("parseHevyCsv", () => {
  it("groups rows into workouts and exercises, ordered by set_index", () => {
    const { workouts, warnings } = parseHevyCsv(KG_CSV, TZ);
    expect(warnings).toEqual([]);
    expect(workouts.map((w) => w.title)).toEqual(["Push Day", "Morning Run"]);
    const pd = workouts[0];
    expect(pd.externalId).toBe("hevy:10 Dec 2024, 18:30|Push Day");
    expect(pd.description).toBe("Felt strong, slept 8h");
    expect(pd.exercises.map((e) => e.title)).toEqual(["Bench Press (Barbell)", "Lateral Raise (Dumbbell)", "Plank", "Zercher Squat (Barbell)"]);
    expect(pd.exercises[0].notes).toBe('Paused reps, "touch and go" on the last');
    expect(pd.exercises[0].sets.map((s) => s.kind)).toEqual(["warmup", "working", "working", "backoff"]);
    expect(workouts[1].description).toBe('Easy pace,\nfelt "fine"');
  });

  it("splits the same exercise added twice in a row (set_index repeats)", () => {
    const csv = [HEADER, push("Plank", 0, "normal", "", "", { ...none, dur: "30" }), push("Plank", 1, "normal", "", "", { ...none, dur: "30" }), push("Plank", 0, "normal", "", "", { ...none, dur: "45" })].join("\n");
    const { workouts } = parseHevyCsv(csv, TZ);
    expect(workouts[0].exercises.map((e) => e.sets.length)).toEqual([2, 1]);
  });

  it("throws on a file that is not a Hevy export", () => {
    expect(() => parseHevyCsv("date,weight\n2024-01-01,80", TZ)).toThrow(/Hevy/);
    expect(() => parseHevyCsv("", TZ)).toThrow();
  });

  it("warns about rows whose start time cannot be read", () => {
    const csv = [HEADER, `"X","not a date","","","Plank","","",0,"normal",,,,30,`].join("\n");
    const { workouts, warnings } = parseHevyCsv(csv, TZ);
    expect(workouts).toHaveLength(0);
    expect(warnings[0]).toMatch(/1 row skipped/);
  });
});

// ------------------------------------------------------------------ database

describe("planHevyImport + apply (fake-indexeddb)", () => {
  it("previews without writing, then imports sessions, exercises and sets", async () => {
    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(plan.preview).toMatchObject({
      source: "hevy", workouts: 2, merged: 0, sets: 8, duplicates: 0, cardio: 0, bodyweights: 0,
      dateRange: { from: "2024-12-10", to: "2024-12-11" },
    });
    expect(plan.preview.newExercises.sort()).toEqual(["Running", "Zercher Squat (Barbell)"]);
    expect(await db().sessions.count()).toBe(0);

    const progress: number[] = [];
    const res = await plan.apply((f) => progress.push(f));
    expect(res.workouts).toBe(2);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));

    const [s] = await sessionsBy("Push Day");
    expect(s).toMatchObject({
      status: "completed", programId: null, programDayId: null, dateKey: "2024-12-10",
      startedAt: "2024-12-10T18:30:00.000Z", endedAt: "2024-12-10T19:45:00.000Z", activeMs: 75 * 60_000,
      notes: "Felt strong, slept 8h", deletedAt: null,
    });
    expect(s.metrics).toMatchObject({ source: "hevy", sourceApp: "Hevy", externalId: "hevy:10 Dec 2024, 18:30|Push Day", description: "Felt strong, slept 8h" });
    expect(s.metrics?.importedAt).toBeTruthy();

    const blocks = await setsOf(s.id);
    expect(blocks.map((b) => b.we.exerciseId).slice(0, 3)).toEqual(["barbell-bench-press", "db-lateral-raise", "plank"]);
    expect(blocks[0].we).toMatchObject({ notes: 'Paused reps, "touch and go" on the last', role: "accessory", programExerciseId: null, prescription: null });

    const bench = blocks[0].sets;
    expect(bench.map((x) => [x.kind, x.weight, x.reps, x.rir])).toEqual([
      ["warmup", 60, 10, null],
      ["working", 100, 5, 2],
      ["working", 100, 4, 0],
      ["backoff", 80, 8, 0.5],
    ]);
    expect(bench.map((x) => x.metrics?.sourceType)).toEqual(["warmup", "normal", "failure", "dropset"]);
    expect(bench[1].metrics?.rpe).toBe(8);
    expect(bench.every((x) => x.isPr === false && x.completedAt)).toBe(true);
    // Completion times are spread across the workout, in order, never after it ends.
    const times = (await db().sets.where("sessionId").equals(s.id).toArray()).map((x) => x.completedAt!).sort();
    expect(times[0] > s.startedAt!).toBe(true);
    expect(times.at(-1)).toBe(s.endedAt);

    expect(blocks[1].sets[0].metrics?.supersetId).toBe("0");

    // Timed plank: no weight or reps invented.
    const plank = blocks[2].sets[0];
    expect(plank).toMatchObject({ weight: null, reps: null, rir: null });
    expect(plank.metrics).toMatchObject({ durationSec: 60, sourceType: "normal" });

    // Unmatched lift became a custom exercise.
    const zercher = (await db().exercises.get(blocks[3].we.exerciseId))!;
    expect(zercher).toMatchObject({ name: "Zercher Squat (Barbell)", isCustom: true, equipment: "barbell", pattern: "squat" });

    // Cardio-ish row: distance + duration in metrics, session distance summed.
    const [run] = await sessionsBy("Morning Run");
    const runSets = await setsOf(run.id);
    expect(runSets[0].sets[0]).toMatchObject({ weight: null, reps: null });
    expect(runSets[0].sets[0].metrics).toMatchObject({ distanceKm: 5.2, durationSec: 1860 });
    expect(run.metrics?.distanceKm).toBe(5.2);
    expect(run.notes).toBe('Easy pace,\nfelt "fine"');
    const running = (await db().exercises.get(runSets[0].we.exerciseId))!;
    expect(running).toMatchObject({ isCustom: true, pattern: "cardio" });

    // Every write was queued for sync.
    const outbox = await db().outbox.toArray();
    expect(outbox.filter((o) => o.table === "sessions")).toHaveLength(2);
    expect(outbox.filter((o) => o.table === "sets")).toHaveLength(8);
    expect(outbox.filter((o) => o.table === "exercises")).toHaveLength(2);
  });

  it("converts lbs and miles to kg and km, and uses the settings timezone by default", async () => {
    const plan = await planHevyImport(LBS_CSV); // settings timezone: Asia/Kolkata
    await plan.apply();
    const [s] = await sessionsBy("Leg Day");
    expect(s.startedAt).toBe("2024-12-12T11:30:00.000Z");
    expect(s.dateKey).toBe("2024-12-12");
    const [squat, tread] = await setsOf(s.id);
    expect(squat.we.exerciseId).toBe("back-squat");
    expect(squat.sets[0].weight).toBeCloseTo(225 * KG_PER_LB, 5);
    expect(squat.sets[0].rir).toBeNull();
    expect(squat.sets[1].rir).toBe(3);
    expect(tread.sets[0].metrics?.distanceKm).toBeCloseTo(1.609344, 6);
    expect(tread.sets[0].metrics?.durationSec).toBe(600);
  });

  it("re-importing the same file skips every workout and writes nothing", async () => {
    await (await planHevyImport(KG_CSV, { timeZone: TZ })).apply();
    const counts = async () => [await db().sessions.count(), await db().sets.count(), await db().exercises.count()];
    const before = await counts();

    const again = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(again.preview).toMatchObject({ workouts: 0, merged: 0, sets: 0, duplicates: 2, newExercises: [], dateRange: null });
    const res = await again.apply();
    expect(res.duplicates).toBe(2);
    expect(await counts()).toEqual(before);
  });

  it("apply() is idempotent on the same plan", async () => {
    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    await plan.apply();
    const second = await plan.apply();
    expect(second).toMatchObject({ workouts: 0, duplicates: 2 });
    expect(await db().sessions.count()).toBe(2);
    expect((await db().exercises.toArray()).filter((e) => e.isCustom)).toHaveLength(2);
  });

  it("a deleted earlier import does not block re-importing", async () => {
    await (await planHevyImport(KG_CSV, { timeZone: TZ })).apply();
    const [s] = await sessionsBy("Push Day");
    await repo.remove("sessions", s.id);
    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 1, duplicates: 1 });
  });

  it("fills an overlapping Apple Health session that has no sets instead of creating a new one", async () => {
    const health = await repo.create("sessions", {
      programId: null, programDayId: null, programDayOrder: null, name: "Traditional Strength Training", dateKey: "2024-12-10",
      programWeek: null, isCalibration: false, isDeload: false, status: "completed",
      startedAt: "2024-12-10T18:28:00.000Z", endedAt: "2024-12-10T19:50:00.000Z", activeMs: 82 * 60_000, pausedMs: 0, interruptedMs: 0,
      segmentStartedAt: null, lastSeenAt: null, currentExerciseId: null, restTimer: null, notes: "", safetyAck: false, stoppedForSafety: false,
      metrics: { source: "apple_health", sourceApp: "Apple Watch", externalId: "ah:abc", avgHr: 128, maxHr: 171, activeKcal: 420 },
    });
    // A second Apple Health session on another day must be left alone.
    const other = await repo.create("sessions", { ...health, id: undefined, startedAt: "2024-12-09T10:00:00.000Z", endedAt: "2024-12-09T11:00:00.000Z", dateKey: "2024-12-09" });

    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 1, merged: 1, sets: 8 });
    await plan.apply();

    expect(await sessionsBy("Push Day")).toHaveLength(1);
    const merged = (await db().sessions.get(health.id))!;
    expect(merged.name).toBe("Push Day");
    expect(merged.notes).toBe("Felt strong, slept 8h");
    expect(merged.startedAt).toBe("2024-12-10T18:28:00.000Z"); // the watch's times stay
    expect(merged.metrics).toMatchObject({
      source: "apple_health", sourceApp: "Apple Watch", avgHr: 128, maxHr: 171, activeKcal: 420,
      externalId: "hevy:10 Dec 2024, 18:30|Push Day", description: "Felt strong, slept 8h",
      externalIds: ["ah:abc", "hevy:10 Dec 2024, 18:30|Push Day"],
    });
    expect((await setsOf(health.id)).flatMap((b) => b.sets)).toHaveLength(7);
    expect((await db().sessions.get(other.id))!.name).toBe("Traditional Strength Training");

    // Re-import: the merged session is recognised.
    const again = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(again.preview).toMatchObject({ workouts: 0, merged: 0, duplicates: 2 });
  });

  it("does not merge into an Apple Health session that already has sets", async () => {
    const health = await repo.create("sessions", {
      programId: null, programDayId: null, programDayOrder: null, name: "Strength", dateKey: "2024-12-10",
      programWeek: null, isCalibration: false, isDeload: false, status: "completed",
      startedAt: "2024-12-10T18:00:00.000Z", endedAt: "2024-12-10T20:00:00.000Z", activeMs: 0, pausedMs: 0, interruptedMs: 0,
      segmentStartedAt: null, lastSeenAt: null, currentExerciseId: null, restTimer: null, notes: "", safetyAck: false, stoppedForSafety: false,
      metrics: { source: "apple_health", externalId: "ah:x" },
    });
    await repo.create("sets", {
      sessionId: health.id, workoutExerciseId: "we", exerciseId: "plank", order: 0, kind: "working",
      targetWeight: null, targetRepMin: null, targetRepMax: null, targetRir: null, weight: null, reps: 1, rir: null,
      completedAt: "2024-12-10T18:10:00.000Z", isPr: false,
    });
    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 2, merged: 0 });
  });

  it("reuses a custom exercise created by an earlier import", async () => {
    await (await planHevyImport(KG_CSV, { timeZone: TZ })).apply();
    const later = KG_CSV.replaceAll("10 Dec 2024", "17 Dec 2024").replaceAll("11 Dec 2024", "18 Dec 2024");
    const plan = await planHevyImport(later, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 2, newExercises: [] });
    await plan.apply();
    expect((await db().exercises.toArray()).filter((e) => e.isCustom)).toHaveLength(2);
  });

  it("keeps metrics under the sync size caps (sessions 8000 B, sets 2000 B); notes keep the full text", async () => {
    const long = "Great session 💪, ".repeat(600); // ~10k chars, multi-byte
    const longTitle = "T".repeat(500);
    const csv = [
      HEADER,
      `"${longTitle}","10 Dec 2024, 18:30","10 Dec 2024, 19:45","${long}","Plank","${"s".repeat(300)}","",0,"${"x".repeat(300)}",,,,60,`,
    ].join("\n");
    await (await planHevyImport(csv, { timeZone: TZ })).apply();
    const [s] = await db().sessions.toArray();
    expect(s.notes).toBe(long.trim());
    const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
    expect(bytes(s.metrics)).toBeLessThanOrEqual(8000);
    expect(s.metrics!.description!.endsWith("…")).toBe(true);
    const [set] = await db().sets.toArray();
    expect(bytes(set.metrics)).toBeLessThanOrEqual(2000);
    // Deterministic id: re-import still dedupes.
    expect((await planHevyImport(csv, { timeZone: TZ })).preview.duplicates).toBe(1);
  });

  it("treats an id listed in metrics.externalIds as already imported", async () => {
    await repo.create("sessions", {
      programId: null, programDayId: null, programDayOrder: null, name: "Merged earlier", dateKey: "2024-12-11",
      programWeek: null, isCalibration: false, isDeload: false, status: "completed",
      startedAt: "2024-12-11T07:00:00.000Z", endedAt: "2024-12-11T07:31:00.000Z", activeMs: 0, pausedMs: 0, interruptedMs: 0,
      segmentStartedAt: null, lastSeenAt: null, currentExerciseId: null, restTimer: null, notes: "", safetyAck: false, stoppedForSafety: false,
      metrics: { source: "apple_health", externalId: "ah:run", externalIds: ["ah:run", "hevy:11 Dec 2024, 07:00|Morning Run"] },
    });
    const plan = await planHevyImport(KG_CSV, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 1, merged: 0, duplicates: 1 });
  });

  it("header-only file: nothing to import, with a warning", async () => {
    const plan = await planHevyImport(HEADER, { timeZone: TZ });
    expect(plan.preview).toMatchObject({ workouts: 0, sets: 0, dateRange: null });
    expect(plan.preview.warnings).toContain("No workouts found in this file.");
    const progress: number[] = [];
    await plan.apply((f) => progress.push(f));
    expect(progress.at(-1)).toBe(1);
  });
});
