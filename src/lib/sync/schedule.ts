/**
 * Sync scheduling policy (pure, no timers): how often automatic triggers may
 * reach Supabase. Tuned for the free tier: no tight polling, writes are
 * coalesced, foreground triggers are throttled and failures back off.
 */

export const SYNC_POLICY = {
  /** Quiet period after the last local write before a sync runs. */
  writeDebounceMs: 5_000,
  /** A burst of writes never waits longer than this from its first write. */
  writeMaxWaitMs: 60_000,
  /** Quiet period after a workout is finished (sync it promptly). */
  finishDebounceMs: 1_000,
  /** App open / tab visible again: at most one sync per this gap. */
  foregroundMinGapMs: 60_000,
  /** Background pull for other devices' changes; only while the tab is visible. */
  intervalMs: 5 * 60_000,
  /** Failure backoff: ~2 s, 4 s, 8 s ... capped. */
  backoffBaseMs: 2_000,
  backoffCapMs: 15 * 60_000,
} as const;

export type SyncReason =
  | "start" | "manual" | "interval" | "online" | "write" | "finish" | "visible" | "auth" | "unload" | "resolve" | "retry";

/**
 * Delay for a debounced (coalesced) sync. Each new write restarts the quiet
 * period, but a burst that started at `burstStartedAt` fires no later than
 * `maxWaitMs` after it began.
 */
export function debounceDelay(
  burstStartedAt: number, now: number,
  quietMs: number = SYNC_POLICY.writeDebounceMs, maxWaitMs: number = SYNC_POLICY.writeMaxWaitMs,
): number {
  return Math.max(0, Math.min(quietMs, burstStartedAt + maxWaitMs - now));
}

/** Exponential backoff with jitter (half fixed, half random), capped at 15 min. */
export function backoffDelay(failures: number, rand: () => number = Math.random): number {
  const base = Math.min(SYNC_POLICY.backoffCapMs, SYNC_POLICY.backoffBaseMs * 2 ** Math.max(0, failures - 1));
  return Math.round(base / 2 + rand() * (base / 2));
}

export interface GateInput {
  reason: SyncReason;
  /** Sync now button, online event, sign-in, app start: skip every limit. */
  force: boolean;
  now: number;
  /** Next automatic retry allowed after failures (ms epoch), or null. */
  retryAt: number | null;
  hidden: boolean;
  pending: number;
  /** When the last cycle started (ms epoch), or null. */
  lastAttemptAt: number | null;
}

/** May an automatic trigger start a sync cycle now? */
export function shouldAutoSync(i: GateInput): boolean {
  if (i.force) return true;
  if (i.retryAt !== null && i.now < i.retryAt) return false;
  if ((i.reason === "interval" || i.reason === "retry") && i.hidden && i.pending === 0) return false;
  if ((i.reason === "visible" || i.reason === "interval") && i.lastAttemptAt !== null && i.now - i.lastAttemptAt < SYNC_POLICY.foregroundMinGapMs) {
    return false;
  }
  return true;
}
