import { describe, expect, it } from "vitest";
import type { WorkoutSession } from "@/lib/types";
import {
  activeElapsed, adjustRest, endClock, heartbeat, pause, reconcileOnOpen, restRemaining, resume, startClock, startRest,
} from "./clock";

type Clock = ReturnType<typeof startClock>;
const T0 = Date.UTC(2026, 11, 10, 8, 0, 0);
const min = 60_000;
const apply = (s: Clock, p: Partial<Clock>): Clock => ({ ...s, ...p });

describe("time accounting", () => {
  it("accrues active time from timestamps", () => {
    let s = startClock(T0);
    s = apply(s, heartbeat(s, T0 + 10_000));
    s = apply(s, heartbeat(s, T0 + 20_000));
    expect(activeElapsed(s, T0 + 25_000)).toBe(25_000);
  });

  it("an interruption gap is NOT counted as active time and never completes the session", () => {
    let s = startClock(T0);
    s = apply(s, heartbeat(s, T0 + 5 * min)); // last seen at 5 min
    const reopened = T0 + 45 * min; // app reopened 40 min later
    s = apply(s, reconcileOnOpen(s, reopened));
    expect(s.status).toBe("interrupted");
    expect(s.activeMs).toBe(5 * min);
    expect(s.interruptedMs).toBe(40 * min);
    expect(activeElapsed(s, reopened + 10 * min)).toBe(5 * min); // frozen while interrupted
    expect(s.endedAt).toBeNull();

    // Resume 2 minutes later: those 2 minutes are also away time; active continues from resume.
    s = apply(s, resume(s, reopened + 2 * min));
    expect(s.status).toBe("in_progress");
    expect(s.interruptedMs).toBe(42 * min);
    expect(activeElapsed(s, reopened + 5 * min)).toBe(8 * min);
  });

  it("a short gap (reload) is a normal heartbeat", () => {
    let s = startClock(T0);
    s = apply(s, reconcileOnOpen(s, T0 + 30_000));
    expect(s.status).toBe("in_progress");
    expect(s.activeMs).toBe(30_000);
    expect(s.interruptedMs).toBe(0);
  });

  it("locking the phone during a rest timer extends the threshold to rest end + 60 s", () => {
    let s = startClock(T0);
    s = apply(s, { restTimer: startRest("set1", 180, T0), lastSeenAt: new Date(T0).toISOString() });
    s = apply(s, reconcileOnOpen(s, T0 + 3.5 * min)); // within 180 s + 60 s
    expect(s.status).toBe("in_progress");
    let t = startClock(T0);
    t = apply(t, { restTimer: startRest("set1", 180, T0) });
    t = apply(t, reconcileOnOpen(t, T0 + 10 * min));
    expect(t.status).toBe("interrupted");
  });

  it("pause time goes to pausedMs, not active", () => {
    let s = startClock(T0);
    s = apply(s, pause(s, T0 + 10 * min));
    expect(activeElapsed(s, T0 + 20 * min)).toBe(10 * min);
    s = apply(s, resume(s, T0 + 20 * min));
    expect(s.pausedMs).toBe(10 * min);
    s = apply(s, endClock(s, T0 + 30 * min, "completed"));
    expect(s.activeMs).toBe(20 * min);
    expect(s.status).toBe("completed");
  });

  it("a paused session that was closed stays paused (no interruption)", () => {
    let s = startClock(T0);
    s = apply(s, pause(s, T0 + min));
    s = apply(s, reconcileOnOpen(s, T0 + 60 * min));
    expect(s.status).toBe("paused");
    expect(s.interruptedMs).toBe(0);
  });
});

describe("rest timer", () => {
  it("remaining = startedAt + duration - now (never interval counting)", () => {
    const t = startRest("x", 120, T0);
    expect(restRemaining(t, T0)).toBe(120);
    expect(restRemaining(t, T0 + 45_000)).toBe(75);
    expect(restRemaining(t, T0 + 10 * min)).toBe(0);
    expect(restRemaining(null, T0)).toBe(0);
  });
  it("+15 / -15 adjusts the duration, not below elapsed", () => {
    const t = startRest("x", 120, T0);
    expect(restRemaining(adjustRest(t, 15, T0 + 30_000), T0 + 30_000)).toBe(105);
    expect(restRemaining(adjustRest(t, -15, T0 + 30_000), T0 + 30_000)).toBe(75);
    expect(restRemaining(adjustRest(t, -200, T0 + 30_000), T0 + 30_000)).toBe(0);
  });
  it("survives a reload: same timestamps, same remaining", () => {
    const t = startRest("x", 90, T0);
    const json = JSON.parse(JSON.stringify(t)) as WorkoutSession["restTimer"];
    expect(restRemaining(json, T0 + 30_000)).toBe(60);
  });
});
