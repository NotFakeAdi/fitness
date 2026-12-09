import { describe, expect, it } from "vitest";
import { detectPrs, volumeOf } from "./stats";

const s = (kind: "warmup" | "top" | "working", weight: number | null, reps: number | null, done = true) => ({ kind, weight, reps, completedAt: done ? "x" : null });

describe("volume", () => {
  it("counts completed non-warm-up sets only, skips assisted", () => {
    expect(volumeOf([s("warmup", 40, 5), s("top", 85, 5), s("working", 70, 8), s("working", 70, 8, false)])).toBe(985);
    expect(volumeOf([s("working", 40, 8)], () => "assisted")).toBe(0);
  });
});

describe("PR detection", () => {
  it("no PRs without history", () => {
    expect(detectPrs({ kind: "top", weight: 85, reps: 5 }, [])).toEqual([]);
  });
  it("heaviest weight, best e1RM, most reps at a weight", () => {
    const prev = [{ kind: "top" as const, weight: 85, reps: 5 }, { kind: "working" as const, weight: 80, reps: 8 }];
    expect(detectPrs({ kind: "top", weight: 87.5, reps: 3 }, prev).map((h) => h.kind)).toContain("weight");
    expect(detectPrs({ kind: "top", weight: 85, reps: 7 }, prev).map((h) => h.kind).sort()).toEqual(["e1rm", "reps"]);
    expect(detectPrs({ kind: "top", weight: 85, reps: 5 }, prev)).toEqual([]);
  });
  it("warm-ups never PR; assisted skips weight PRs", () => {
    expect(detectPrs({ kind: "warmup", weight: 200, reps: 1 }, [{ kind: "top", weight: 85, reps: 5 }])).toEqual([]);
    expect(detectPrs({ kind: "working", weight: 60, reps: 6 }, [{ kind: "working", weight: 40, reps: 6 }], "assisted")).toEqual([]);
  });
});
