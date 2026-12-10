import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FoodSnapshot } from "../../types";
import { activityKey, bridgeExternalId, cardioTypeForActivity, estimateActiveKcal, hkActivityType, isStrengthActivity, prettyActivity } from "./activity";
import { aggregateNutrition, type FoodEntryLite } from "./nutrition";
import { isAsleepStage, sleepMinutesByDay } from "./sleep";
import { cameFromHealth, isFromHealthNote } from "./store";
import { bearerToken, hashToken, TOKEN_RE } from "./token";

const IST = "Asia/Kolkata";
const ms = (s: string) => Date.parse(s);

describe("token", () => {
  const tok = `dusk_${"ab".repeat(32)}`;
  it("hashes like Postgres sha256 hex", () => {
    expect(hashToken(tok)).toBe(createHash("sha256").update(tok).digest("hex"));
    expect(hashToken(tok)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("reads only well-formed bearer tokens", () => {
    expect(TOKEN_RE.test(tok)).toBe(true);
    expect(bearerToken(`Bearer ${tok}`)).toBe(tok);
    expect(bearerToken(`bearer   ${tok} `)).toBe(tok);
    expect(bearerToken(tok)).toBeNull();
    expect(bearerToken("Bearer dusk_short")).toBeNull();
    expect(bearerToken(`Bearer ${tok.toUpperCase()}`)).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("activity mapping", () => {
  it("normalises Shortcut and HealthKit names", () => {
    expect(activityKey("Traditional Strength Training")).toBe("traditionalstrengthtraining");
    expect(activityKey("HKWorkoutActivityTypeTraditionalStrengthTraining")).toBe("traditionalstrengthtraining");
    expect(hkActivityType("Traditional Strength Training")).toBe("HKWorkoutActivityTypeTraditionalStrengthTraining");
    expect(hkActivityType("HIIT")).toBe("HKWorkoutActivityTypeHighIntensityIntervalTraining");
    expect(hkActivityType("HKWorkoutActivityTypeWalking")).toBe("HKWorkoutActivityTypeWalking");
  });
  it("classifies like the export importer", () => {
    expect(isStrengthActivity("Functional Strength Training")).toBe(true);
    expect(isStrengthActivity("Core Training")).toBe(true);
    expect(isStrengthActivity("Walking")).toBe(false);
    expect(cardioTypeForActivity("Stair Climbing")).toBe("stair master");
    expect(cardioTypeForActivity("High Intensity Interval Training")).toBe("intervals");
    expect(cardioTypeForActivity("Mixed Cardio")).toBe("other");
    expect(prettyActivity("Mixed Cardio")).toBe("Mixed cardio");
  });
  it("external id is stable for the same instant", () => {
    const a = bridgeExternalId("Walking", ms("2026-12-11T02:12:00Z"));
    expect(a).toBe("health:HKWorkoutActivityTypeWalking|2026-12-11T02:12:00.000Z");
    expect(bridgeExternalId("HKWorkoutActivityTypeWalking", ms("2026-12-11T07:42:00+05:30"))).toBe(a);
  });
  it("estimates active kcal only when it can", () => {
    expect(estimateActiveKcal("strength", 60, 80)).toBe(320);
    expect(estimateActiveKcal("other", 60, 80)).toBeNull();
    expect(estimateActiveKcal("run", 30, null)).toBeNull();
  });
});

describe("sleep", () => {
  it("only asleep stages", () => {
    expect(isAsleepStage("Core")).toBe(true);
    expect(isAsleepStage("Asleep (Unspecified)")).toBe(true);
    expect(isAsleepStage("Asleep Unspecified")).toBe(true);
    expect(isAsleepStage("Deep")).toBe(true);
    expect(isAsleepStage("REM")).toBe(true);
    expect(isAsleepStage(undefined)).toBe(true);
    expect(isAsleepStage("Awake")).toBe(false);
    expect(isAsleepStage("In Bed")).toBe(false);
  });
  it("merges overlaps and sums per wake date", () => {
    const m = sleepMinutesByDay([
      { startMs: ms("2026-12-10T17:30:00Z"), endMs: ms("2026-12-10T21:30:00Z"), stage: "Core" }, // 23:00-03:00 IST
      { startMs: ms("2026-12-10T20:30:00Z"), endMs: ms("2026-12-11T00:30:00Z"), stage: "Asleep" }, // overlaps, -> 06:00 IST
      { startMs: ms("2026-12-10T16:30:00Z"), endMs: ms("2026-12-11T01:30:00Z"), stage: "In Bed" }, // ignored
      { startMs: ms("2026-12-11T01:00:00Z"), endMs: ms("2026-12-11T01:20:00Z"), stage: "Awake" }, // ignored
      { startMs: ms("2026-12-11T08:30:00Z"), endMs: ms("2026-12-11T09:00:00Z"), stage: "Core" }, // nap 14:00 IST
    ], IST);
    expect(m.get("2026-12-11")).toBe(7 * 60 + 30);
    expect(m.size).toBe(1);
  });
});

describe("nutrition aggregation", () => {
  const snap = (cal: number | null, p: number | null, fiber: number | null = null): FoodSnapshot => ({
    name: "x", brand: null, servingQty: 100, servingUnit: "g", servingGrams: 100,
    nutrients: { calories: cal, protein: p, carbs: 10, fat: 5, fiber, micros: {} }, source: "manual",
  });
  const e = (date: string, group: string | null, qty: number, s: FoodSnapshot, at: string, deleted = false): FoodEntryLite => ({
    date_key: date, logged_at: at, group_label: group, quantity: qty, unit: "g", snapshot: s, deleted_at: deleted ? at : null,
  });

  it("groups per day and slot with the app's maths", () => {
    const items = aggregateNutrition([
      e("2026-12-10", "Breakfast", 200, snap(150, 10, 2), "2026-12-10T02:00:00Z"),
      e("2026-12-10", "breakfast ", 50, snap(400, null), "2026-12-10T02:30:00Z"),
      e("2026-12-10", null, 100, snap(100, 5), "2026-12-10T10:00:00Z"),
      e("2026-12-10", "Lunch", 100, snap(null, 30), "2026-12-10T07:00:00Z"),
      e("2026-12-10", "Dinner", 100, snap(999, 99), "2026-12-10T14:00:00Z", true),
    ], (t) => new Date(t).toISOString());
    expect(items.map((i) => i.id)).toEqual(["nut:2026-12-10:breakfast", "nut:2026-12-10:food"]);
    const b = items[0];
    expect(b).toMatchObject({ kind: "nutrition", kcal: 500, proteinG: 20, carbsG: 25, fatG: 12.5, fiberG: 4, label: "Breakfast", date: "2026-12-10T02:30:00.000Z" });
    expect(items[1]).toMatchObject({ label: "Food", kcal: 100, fiberG: null });
  });
});

describe("echo filters", () => {
  it("knows what came from Health", () => {
    expect(cameFromHealth({ source: "apple_health" })).toBe(true);
    expect(cameFromHealth({ source: "hevy" })).toBe(true);
    expect(cameFromHealth({ externalIds: ["health:HKWorkoutActivityTypeWalking|x"] })).toBe(true);
    expect(cameFromHealth({ avgHr: 120 })).toBe(false);
    expect(cameFromHealth(null)).toBe(false);
    expect(isFromHealthNote("Apple Health")).toBe(true);
    expect(isFromHealthNote("morning, fasted")).toBe(false);
  });
});
