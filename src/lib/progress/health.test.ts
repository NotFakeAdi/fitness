import { describe, expect, it } from "vitest";
import { hasRecentHealth, healthAverage, healthDisplay, healthWindow, recentHealth } from "./health";

const day = (dateKey: string, over: Partial<Record<"steps" | "sleepMin" | "restingHr" | "hrvMs", number | null>> = {}, deletedAt: string | null = null) => ({
  dateKey, steps: null, sleepMin: null, restingHr: null, hrvMs: null, deletedAt, ...over,
});

describe("health summaries", () => {
  const rows = [
    day("2026-12-09", { steps: 9000, restingHr: 57, hrvMs: 50 }),
    day("2026-12-10", { steps: 4000, sleepMin: 420, restingHr: 0 }),
    day("2026-12-11", { steps: 1200 }),
    day("2026-12-11", { steps: 99999 }, "2026-12-11T10:00:00.000Z"),
  ];

  it("recentHealth takes each metric's newest value within the window, skipping zeros and deleted rows", () => {
    const r = recentHealth(rows, "2026-12-11");
    expect(r.any).toBe(true);
    expect(r.values.steps).toEqual({ value: 1200, dateKey: "2026-12-11" });
    expect(r.values.sleepMin).toEqual({ value: 420, dateKey: "2026-12-10" });
    expect(r.values.restingHr).toEqual({ value: 57, dateKey: "2026-12-09" });
    expect(recentHealth(rows, "2026-12-11", 2).values.restingHr).toBeNull();
    expect(recentHealth([], "2026-12-11").any).toBe(false);
  });

  it("healthWindow lists every day oldest first with nulls for gaps", () => {
    const w = healthWindow(rows, "steps", "2026-12-11", 4);
    expect(w).toEqual([
      { dateKey: "2026-12-08", value: null },
      { dateKey: "2026-12-09", value: 9000 },
      { dateKey: "2026-12-10", value: 4000 },
      { dateKey: "2026-12-11", value: 1200 },
    ]);
    expect(healthAverage(w)).toEqual({ value: (9000 + 4000 + 1200) / 3, days: 3 });
    expect(healthAverage([{ value: null }])).toEqual({ value: null, days: 0 });
  });

  it("hasRecentHealth and display units", () => {
    expect(hasRecentHealth(rows, "2026-12-11")).toBe(true);
    expect(hasRecentHealth(rows, "2027-03-01")).toBe(false);
    expect(healthDisplay("sleepMin", 450)).toBe(7.5);
    expect(healthDisplay("steps", 450)).toBe(450);
  });
});
