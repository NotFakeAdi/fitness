import { describe, expect, it } from "vitest";
import { loggedSetGaps, secondsPerRep } from "./set-timing";

describe("logged set timing", () => {
  it("measures gaps in completion order and skips missing or invalid timestamps", () => {
    const gaps = loggedSetGaps([
      { id: "second", completedAt: "2026-12-11T01:02:30Z" },
      { id: "unfinished", completedAt: null },
      { id: "first", completedAt: "2026-12-11T01:01:00Z" },
      { id: "invalid", completedAt: "yesterday" },
      { id: "third", completedAt: "2026-12-11T01:05:00Z" },
    ]);
    expect([...gaps]).toEqual([["second", 90_000], ["third", 150_000]]);
  });

  it("derives average rep time only from a positive duration and rep count", () => {
    expect(secondsPerRep(25, 10)).toBe(2.5);
    expect(secondsPerRep(undefined, 10)).toBeNull();
    expect(secondsPerRep(25, null)).toBeNull();
    expect(secondsPerRep(25, 0)).toBeNull();
  });
});
