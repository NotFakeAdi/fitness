import { describe, expect, it } from "vitest";
import { barWeightFor, plateModeFor, platesPerSide, plateStep, snapToLoadable, STANDARD_PLATES } from "./loads";
import { barWeight, gymPrefs, restFeedbackPrefs, trainingPatch, workoutPrefs } from "./prefs";
import { defaultSettings } from "@/lib/settings";
import type { Settings } from "@/lib/types";

const kg = { unit: "kg" as const, bar: 20 };
const lb = { unit: "lb" as const, bar: 45 };

describe("platesPerSide (kg)", () => {
  it("exact load: 100 kg on a 20 kg bar = 25 + 15 per side", () => {
    const b = platesPerSide(100, kg);
    expect(b.perSide).toEqual([25, 15]);
    expect(b.perSideWeight).toBe(40);
    expect(b.total).toBe(100);
    expect(b.remainder).toBe(0);
    expect(b.exact).toBe(true);
    expect(b.belowBar).toBe(false);
  });

  it("groups repeated plates heaviest first", () => {
    const b = platesPerSide(142.5, kg);
    expect(b.perSide).toEqual([25, 25, 10, 1.25]);
    expect(b.perSideGrouped).toEqual([{ plate: 25, count: 2 }, { plate: 10, count: 1 }, { plate: 1.25, count: 1 }]);
    expect(b.total).toBe(142.5);
  });

  it("empty bar", () => {
    const b = platesPerSide(20, kg);
    expect(b.perSide).toEqual([]);
    expect(b.total).toBe(20);
    expect(b.exact).toBe(true);
  });

  it("reports a remainder when the target is not loadable", () => {
    const b = platesPerSide(101, kg);
    expect(b.total).toBe(100);
    expect(b.remainder).toBe(1);
    expect(b.exact).toBe(false);
    expect(platesPerSide(63.7, kg).remainder).toBe(1.2);
  });

  it("target below the bar: bar only, negative remainder, flagged", () => {
    const b = platesPerSide(15, kg);
    expect(b.belowBar).toBe(true);
    expect(b.perSide).toEqual([]);
    expect(b.total).toBe(20);
    expect(b.remainder).toBe(-5);
    expect(b.exact).toBe(false);
  });

  it("is floating-point safe", () => {
    const b = platesPerSide(22.5, kg); // 1.25 per side
    expect(b.perSide).toEqual([1.25]);
    expect(b.remainder).toBe(0);
    const c = platesPerSide(0.1 + 0.2 + 57.2, kg); // 57.5000000001
    expect(c.total).toBe(57.5);
    expect(c.exact).toBe(true);
    expect(c.perSide).toEqual([15, 2.5, 1.25]);
  });

  it("bad input is treated as 0", () => {
    expect(platesPerSide(Number.NaN, kg).belowBar).toBe(true);
    expect(platesPerSide(-10, { unit: "kg", bar: 0 }).total).toBe(0);
  });

  it("custom plate inventory", () => {
    const b = platesPerSide(60, { unit: "kg", bar: 20, plates: [10, 5] });
    expect(b.perSide).toEqual([10, 10]);
  });
});

describe("platesPerSide (lb)", () => {
  it("225 lb on a 45 lb bar = two 45s", () => {
    const b = platesPerSide(225, lb);
    expect(b.perSide).toEqual([45, 45]);
    expect(b.exact).toBe(true);
  });
  it("185 lb = 45 + 25 per side", () => {
    expect(platesPerSide(185, lb).perSide).toEqual([45, 25]);
  });
  it("lb remainder when not a 5 lb step", () => {
    const b = platesPerSide(137, lb);
    expect(b.perSide).toEqual([45]);
    expect(b.total).toBe(135);
    expect(b.remainder).toBe(2);
  });
  it("uses the lb plate set by default", () => {
    expect(STANDARD_PLATES.lb).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(STANDARD_PLATES.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
  });
});

describe("plates-only (Smith) mode", () => {
  it("bar 0: the entered weight is plates only", () => {
    const b = platesPerSide(50, { unit: "kg", bar: 0 });
    expect(b.perSide).toEqual([25]);
    expect(b.total).toBe(50);
    expect(b.belowBar).toBe(false);
  });
  it("0 kg = nothing loaded, exact", () => {
    const b = platesPerSide(0, { unit: "kg", bar: 0 });
    expect(b.perSide).toEqual([]);
    expect(b.exact).toBe(true);
  });
});

describe("bars, steps and snapping", () => {
  it("bar presets in both units", () => {
    expect(barWeightFor("standard", "kg")).toBe(20);
    expect(barWeightFor("standard", "lb")).toBe(45);
    expect(barWeightFor("womens", "kg")).toBe(15);
    expect(barWeightFor("womens", "lb")).toBe(35);
    expect(barWeightFor("ez", "kg")).toBe(10);
    expect(barWeightFor("ez", "lb")).toBe(25);
    expect(barWeightFor("custom", "kg", 12)).toBe(12);
    expect(barWeightFor("custom", "lb", 12)).toBe(26.46);
    expect(barWeightFor("custom", "kg", null)).toBe(20);
  });
  it("plate step = smallest pair", () => {
    expect(plateStep("kg")).toBe(2.5);
    expect(plateStep("lb")).toBe(5);
  });
  it("snaps to loadable totals", () => {
    expect(snapToLoadable(101, kg)).toBe(100);
    expect(snapToLoadable(101, kg, "up")).toBe(102.5);
    expect(snapToLoadable(10, kg)).toBe(20);
    expect(snapToLoadable(137, lb, "down")).toBe(135);
    expect(snapToLoadable(12, { unit: "kg", bar: 0 })).toBe(12.5);
  });
  it("plate mode by load type / equipment", () => {
    expect(plateModeFor("weight", "barbell")).toBe("barbell");
    expect(plateModeFor("weight")).toBe("barbell");
    expect(plateModeFor("plates", "smith")).toBe("plates");
    expect(plateModeFor("weight", "smith")).toBe("plates");
    expect(plateModeFor("weight", "dumbbell")).toBeNull();
    expect(plateModeFor("assisted", "assisted machine")).toBeNull();
    expect(plateModeFor("bodyweight")).toBeNull();
  });
});

describe("prefs: safe defaults for older settings", () => {
  const base = defaultSettings("2026-01-01T00:00:00.000Z");
  it("missing fields fall back to defaults", () => {
    expect(gymPrefs(base)).toEqual({ barPreset: "standard", customBarKg: null });
    expect(workoutPrefs(base)).toEqual({ wakeLock: true });
    expect(restFeedbackPrefs(base)).toEqual({ sound: true, vibrate: true });
    expect(gymPrefs(undefined).barPreset).toBe("standard");
    expect(barWeight(undefined, "lb")).toBe(45);
  });
  it("reads stored values and rejects junk", () => {
    const s: Settings = { ...base, training: { ...base.training, barPreset: "custom", customBarKg: 7, wakeLock: false } };
    expect(barWeight(s, "kg")).toBe(7);
    expect(workoutPrefs(s).wakeLock).toBe(false);
    const junk = { ...base, training: { ...base.training, barPreset: "nope", customBarKg: -3 } } as unknown as Settings;
    expect(gymPrefs(junk)).toEqual({ barPreset: "standard", customBarKg: null });
  });
  it("sound respects the rest-timer notification switch", () => {
    const s: Settings = { ...base, notifications: { ...base.notifications, restTimer: false } };
    expect(restFeedbackPrefs(s)).toEqual({ sound: false, vibrate: true });
  });
  it("trainingPatch keeps the other training fields", () => {
    expect(trainingPatch(base, { barPreset: "ez" }).training).toEqual({ showRirInput: true, showPrevious: true, barPreset: "ez" });
  });
});
