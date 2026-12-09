import type { RestTimerState, WorkoutSession } from "@/lib/types";

/**
 * Workout clock (pure). All time is derived from timestamps, never from counting intervals.
 *
 *  activeMs       accrues only while status is "in_progress" AND the app is open (heartbeats).
 *  pausedMs       accrues while status is "paused" (explicit pause; also while the app is closed).
 *  interruptedMs  the gap between the last heartbeat and the moment the app came back, when that gap
 *                 is longer than the interruption threshold. The session then becomes "interrupted"
 *                 and waits for the user (Resume / Discard). It NEVER auto-completes.
 *
 * Interruption threshold: 60 s after the last heartbeat. Exception, documented on purpose: if a rest
 * timer was running at the last heartbeat, locking the phone during rest is normal gym behaviour, so
 * the threshold is extended to (rest end + 60 s). A gap beyond that is still an interruption.
 */

export const HEARTBEAT_MS = 10_000;
export const INTERRUPT_AFTER_MS = 60_000;

type ClockFields = Pick<
  WorkoutSession,
  "status" | "startedAt" | "endedAt" | "activeMs" | "pausedMs" | "interruptedMs" | "segmentStartedAt" | "lastSeenAt" | "restTimer"
>;

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : NaN);
const iso = (t: number) => new Date(t).toISOString();

export const isLive = (s: Pick<WorkoutSession, "status">) => s.status === "in_progress" || s.status === "paused" || s.status === "interrupted";

/** Active time right now (ms). */
export function activeElapsed(s: ClockFields, now: number): number {
  if (s.status === "in_progress" && s.segmentStartedAt) return s.activeMs + Math.max(0, now - ms(s.segmentStartedAt));
  return s.activeMs;
}

/** Paused time right now (ms). */
export function pausedElapsed(s: ClockFields, now: number): number {
  if (s.status === "paused" && s.segmentStartedAt) return s.pausedMs + Math.max(0, now - ms(s.segmentStartedAt));
  return s.pausedMs;
}

/** Fresh clock fields for a session starting now. */
export function startClock(now: number): ClockFields {
  return {
    status: "in_progress", startedAt: iso(now), endedAt: null, activeMs: 0, pausedMs: 0, interruptedMs: 0,
    segmentStartedAt: iso(now), lastSeenAt: iso(now), restTimer: null,
  };
}

/** The interruption threshold for this session at its last heartbeat. */
export function interruptThreshold(s: ClockFields): number {
  const seen = ms(s.lastSeenAt);
  if (s.restTimer && !Number.isNaN(seen)) {
    const restEnd = ms(s.restTimer.startedAt) + s.restTimer.durationSec * 1000;
    return Math.max(INTERRUPT_AFTER_MS, restEnd - seen + INTERRUPT_AFTER_MS);
  }
  return INTERRUPT_AFTER_MS;
}

/**
 * Heartbeat while the app is open: bank the running segment into activeMs and
 * stamp lastSeenAt. Returns a patch (only clock fields).
 */
export function heartbeat(s: ClockFields, now: number): Partial<ClockFields> {
  if (s.status === "in_progress") {
    return { activeMs: activeElapsed(s, now), segmentStartedAt: iso(now), lastSeenAt: iso(now) };
  }
  // Interrupted sessions keep lastSeenAt = moment of detection (time away is measured from it).
  return s.status === "paused" ? { lastSeenAt: iso(now) } : {};
}

/**
 * Call when the app opens or becomes visible again. If an in-progress session has not been seen
 * for longer than the threshold, the time up to the last heartbeat stays active, the gap becomes
 * interruptedMs, and the status becomes "interrupted". Otherwise it is a normal heartbeat.
 */
export function reconcileOnOpen(s: ClockFields, now: number): Partial<ClockFields> {
  if (s.status !== "in_progress") return s.status === "paused" ? { lastSeenAt: iso(now) } : {};
  const seen = ms(s.lastSeenAt ?? s.segmentStartedAt);
  if (Number.isNaN(seen)) return heartbeat(s, now);
  const gap = now - seen;
  if (gap <= interruptThreshold(s)) return heartbeat(s, now);
  const banked = s.activeMs + Math.max(0, seen - ms(s.segmentStartedAt ?? s.lastSeenAt));
  return {
    status: "interrupted",
    activeMs: banked,
    interruptedMs: s.interruptedMs + gap,
    // While interrupted, segmentStartedAt marks when the interruption began (last heartbeat).
    segmentStartedAt: iso(seen),
    lastSeenAt: iso(now),
    restTimer: null,
  };
}

export function pause(s: ClockFields, now: number): Partial<ClockFields> {
  if (s.status !== "in_progress") return {};
  return { status: "paused", activeMs: activeElapsed(s, now), segmentStartedAt: iso(now), lastSeenAt: iso(now) };
}

/** Resume from paused or interrupted. */
export function resume(s: ClockFields, now: number): Partial<ClockFields> {
  if (s.status === "paused") {
    return { status: "in_progress", pausedMs: pausedElapsed(s, now), segmentStartedAt: iso(now), lastSeenAt: iso(now) };
  }
  if (s.status === "interrupted") {
    // Time between the interruption being detected and now is also time away from the session.
    const since = ms(s.lastSeenAt);
    const extra = Number.isNaN(since) ? 0 : Math.max(0, now - since);
    return { status: "in_progress", interruptedMs: s.interruptedMs + extra, segmentStartedAt: iso(now), lastSeenAt: iso(now) };
  }
  return {};
}

/** Close the clock: completed or abandoned. Banks the open segment first. */
export function endClock(s: ClockFields, now: number, status: "completed" | "abandoned"): Partial<ClockFields> {
  const patch: Partial<ClockFields> = { status, endedAt: iso(now), segmentStartedAt: null, lastSeenAt: iso(now), restTimer: null };
  if (s.status === "in_progress") patch.activeMs = activeElapsed(s, now);
  if (s.status === "paused") patch.pausedMs = pausedElapsed(s, now);
  if (s.status === "interrupted") {
    const since = ms(s.lastSeenAt);
    patch.interruptedMs = s.interruptedMs + (Number.isNaN(since) ? 0 : Math.max(0, now - since));
  }
  return patch;
}

// ------------------------------------------------------------------ rest timer

export function startRest(setId: string, durationSec: number, now: number): RestTimerState {
  return { setId, startedAt: iso(now), durationSec };
}

/** Seconds left (can be fractional), clamped at 0. remaining = startedAt + duration - now. */
export function restRemaining(t: RestTimerState | null | undefined, now: number): number {
  if (!t) return 0;
  return Math.max(0, (ms(t.startedAt) + t.durationSec * 1000 - now) / 1000);
}

/** Adjust a running timer by +/- seconds (never below the time already elapsed). */
export function adjustRest(t: RestTimerState, deltaSec: number, now: number): RestTimerState {
  const elapsed = (now - ms(t.startedAt)) / 1000;
  return { ...t, durationSec: Math.max(Math.ceil(elapsed), t.durationSec + deltaSec) };
}
