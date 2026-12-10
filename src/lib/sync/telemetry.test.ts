import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ERROR_REPORT_WINDOW_MS, SYNC_ACTIVITY_WINDOW_MS, accumulateSync, logSyncCompleted, logWorkoutsFinished, pickFinished, rateLimit,
  reportSyncError, truncate,
} from "./telemetry";

const NOW = Date.parse("2026-12-10T12:00:00Z");

function fakeSb() {
  const inserts: { table: string; row: Record<string, unknown> }[] = [];
  const sb = {
    from: (table: string) => ({
      insert: vi.fn((row: Record<string, unknown>) => {
        inserts.push({ table, row });
        return Promise.resolve({ error: null });
      }),
    }),
  } as unknown as SupabaseClient;
  return { sb, inserts };
}

describe("rateLimit", () => {
  it("allows a key once per window and prunes old keys", () => {
    const a = rateLimit({}, "boom", NOW);
    expect(a.allowed).toBe(true);
    expect(rateLimit(a.next, "boom", NOW + 1_000).allowed).toBe(false);
    expect(rateLimit(a.next, "other", NOW + 1_000).allowed).toBe(true);
    const later = rateLimit(a.next, "boom", NOW + ERROR_REPORT_WINDOW_MS);
    expect(later.allowed).toBe(true);
  });
});

describe("accumulateSync", () => {
  it("emits immediately the first time, then at most once per hour with totals", () => {
    const first = accumulateSync({ lastAt: null, pushed: 0, pulled: 0 }, { pushed: 2, pulled: 1 }, NOW);
    expect(first.emit).toEqual({ pushed: 2, pulled: 1 });
    const second = accumulateSync(first.state, { pushed: 3, pulled: 4 }, NOW + 60_000);
    expect(second.emit).toBeNull();
    const third = accumulateSync(second.state, { pushed: 1, pulled: 0 }, NOW + SYNC_ACTIVITY_WINDOW_MS);
    expect(third.emit).toEqual({ pushed: 4, pulled: 4 });
    expect(third.state).toEqual({ lastAt: NOW + SYNC_ACTIVITY_WINDOW_MS, pushed: 0, pulled: 0 });
  });
});

describe("pickFinished", () => {
  it("keeps recent, not yet logged sessions only", () => {
    const recent = new Date(NOW - 3_600_000).toISOString();
    const old = new Date(NOW - 5 * 86_400_000).toISOString();
    const ids = pickFinished(
      [{ id: "a", endedAt: recent }, { id: "b", endedAt: old }, { id: "c", endedAt: recent }, { id: "d", endedAt: null }, { id: "a", endedAt: recent }],
      ["c"], NOW,
    );
    expect(ids).toEqual(["a"]);
  });
});

describe("reporters", () => {
  it("truncates and rate-limits error reports", () => {
    const { sb, inserts } = fakeSb();
    const message = "x".repeat(5000) + " unique-1";
    reportSyncError(sb, { message, code: "push_failed", table: "sets", online: true }, NOW);
    reportSyncError(sb, { message, code: "push_failed", table: "sets", online: true }, NOW + 1_000);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe("error_logs");
    expect(inserts[0].row.source).toBe("sync");
    expect((inserts[0].row.message as string).length).toBe(4000);
    expect(inserts[0].row.metadata).toMatchObject({ code: "push_failed", table: "sets", online: true });
  });

  it("never throws when the client throws", () => {
    const sb = { from: () => { throw new Error("nope"); } } as unknown as SupabaseClient;
    expect(() => reportSyncError(sb, { message: "unique-2", code: "x", online: true }, NOW)).not.toThrow();
    expect(() => logSyncCompleted(sb, { pushed: 1, pulled: 1 }, NOW)).not.toThrow();
  });

  it("logs each finished workout once", () => {
    const { sb, inserts } = fakeSb();
    const s = [{ id: "sess-unique", endedAt: new Date(NOW - 60_000).toISOString() }];
    logWorkoutsFinished(sb, s, NOW);
    logWorkoutsFinished(sb, s, NOW + 1_000);
    expect(inserts).toEqual([{ table: "activity_logs", row: { action: "workout_finished", metadata: { sessionId: "sess-unique" } } }]);
  });
});

describe("truncate", () => {
  it("leaves short strings alone", () => {
    expect(truncate("abc", 5)).toBe("abc");
    expect(truncate("abcdef", 3)).toBe("abc");
  });
});
