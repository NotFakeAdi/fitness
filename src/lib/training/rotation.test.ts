import { describe, expect, it } from "vitest";
import { buildSeedProgram } from "@/lib/seed/program";
import type { WorkoutSession } from "@/lib/types";
import { rotationState } from "./rotation";

const program = buildSeedProgram("2026-12-01T00:00:00.000Z");
let n = 0;
function sess(order: number | null, dateKey: string, status: WorkoutSession["status"] = "completed", extra: Partial<WorkoutSession> = {}) {
  n += 1;
  const t = `${dateKey}T10:${String(n % 60).padStart(2, "0")}:00.000Z`;
  return {
    id: `s${n}`, programId: program.id, programDayId: null, programDayOrder: order, status, dateKey,
    startedAt: t, endedAt: status === "completed" || status === "abandoned" ? t : null, updatedAt: t, deletedAt: null, ...extra,
  };
}

describe("sequence-based rotation", () => {
  it("starts at the first day", () => {
    const r = rotationState(program, [], "2026-12-02");
    expect(r.next?.name).toBe("Push 1");
    expect(r.doneToday).toBe(false);
    expect(r.week).toBe(1);
    expect(r.isCalibration).toBe(true);
  });

  it("a missed calendar day continues the sequence (no skipping)", () => {
    // Push 1 on the 2nd, nothing on the 3rd and 4th -> on the 5th the next session is still Pull 1.
    const r = rotationState(program, [sess(0, "2026-12-02")], "2026-12-05");
    expect(r.next?.name).toBe("Pull 1");
    expect(r.doneToday).toBe(false);
  });

  it("never two sessions in one day: done today -> next shown for tomorrow", () => {
    const r = rotationState(program, [sess(0, "2026-12-02"), sess(1, "2026-12-03")], "2026-12-03");
    expect(r.doneToday).toBe(true);
    expect(r.todaySession?.programDayOrder).toBe(1);
    expect(r.next?.name).toBe("Legs A");
  });

  it("a day picked out of order: the suggestion follows what was actually done last", () => {
    // Suggested was Pull 1, but the user chose Legs B.
    const r = rotationState(program, [sess(0, "2026-12-02"), sess(5, "2026-12-03")], "2026-12-04");
    expect(r.next?.name).toBe("Active rest");
  });

  it("abandoned sessions advance the rotation too", () => {
    const r = rotationState(program, [sess(0, "2026-12-02", "abandoned")], "2026-12-03");
    expect(r.next?.name).toBe("Pull 1");
  });

  it("uses the last session's order, not the weekday, and wraps after the rest day", () => {
    const r = rotationState(program, [sess(5, "2026-12-08"), sess(6, "2026-12-09")], "2026-12-10");
    expect(r.next?.name).toBe("Push 1");
    expect(r.week).toBe(2);
    expect(r.isCalibration).toBe(false);
  });

  it("ignores deleted, live and custom sessions", () => {
    const r = rotationState(
      program,
      [
        sess(0, "2026-12-02"),
        sess(1, "2026-12-03", "completed", { deletedAt: "2026-12-03T12:00:00.000Z" }),
        sess(null, "2026-12-03", "completed", { programId: null }),
        sess(1, "2026-12-04", "in_progress"),
      ],
      "2026-12-04",
    );
    expect(r.next?.name).toBe("Pull 1");
    expect(r.doneToday).toBe(false);
    expect(r.live?.status).toBe("in_progress");
  });

  it("week 7 is the deload; the strip marks done/next/upcoming in the current cycle", () => {
    const r = rotationState(program, [sess(0, "2027-01-13"), sess(1, "2027-01-14")], "2027-01-15");
    expect(r.week).toBe(7);
    expect(r.isDeload).toBe(true);
    expect(r.strip.map((s) => s.state)).toEqual(["done", "done", "next", "upcoming", "upcoming", "upcoming", "upcoming"]);
    expect(r.strip[1].dateKey).toBe("2027-01-14");
  });
});
