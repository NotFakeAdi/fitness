/**
 * Best-effort sync telemetry for the admin panel: `error_logs` for sync
 * failures and `activity_logs` for 'sync_completed' / 'workout_finished'.
 * Every call is fire-and-forget: it never throws, never blocks a sync and is
 * rate-limited (in memory + localStorage) so it cannot flood the free tier.
 * Callers only call while signed in and online (RLS also requires a session).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const ERROR_REPORT_WINDOW_MS = 10 * 60_000;
export const SYNC_ACTIVITY_WINDOW_MS = 60 * 60_000;
/** A finished workout older than this when it uploads is history, not a fresh finish. */
export const FINISHED_MAX_AGE_MS = 48 * 60 * 60_000;
const MAX_MESSAGE = 4000;
const MAX_SOURCE = 200;
const MAX_KEYS = 50;
const MAX_LOGGED_SESSIONS = 200;

const KEY_ERRORS = "dusk:sync:errorReports";
const KEY_ACTIVITY = "dusk:sync:activity";
const KEY_FINISHED = "dusk:sync:finishedLogged";

// ---------------------------------------------------------------- pure helpers

export function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max);
}

/**
 * Rate limit by key: allowed when `key` was not reported within `windowMs`.
 * Returns the pruned (and, when allowed, updated) map; the input is not mutated.
 */
export function rateLimit(
  seen: Record<string, number>, key: string, now: number, windowMs: number = ERROR_REPORT_WINDOW_MS,
): { allowed: boolean; next: Record<string, number> } {
  const entries = Object.entries(seen).filter(([, at]) => typeof at === "number" && now - at < windowMs && at <= now);
  const next: Record<string, number> = Object.fromEntries(entries.slice(-(MAX_KEYS - 1)));
  if (key in next) return { allowed: false, next };
  next[key] = now;
  return { allowed: true, next };
}

export interface ActivityState {
  lastAt: number | null;
  pushed: number;
  pulled: number;
}

/**
 * Accumulate one completed sync. Emits the totals since the last log when the
 * window has passed (or nothing was ever logged), then starts a new window.
 */
export function accumulateSync(
  state: ActivityState, delta: { pushed: number; pulled: number }, now: number, windowMs: number = SYNC_ACTIVITY_WINDOW_MS,
): { state: ActivityState; emit: { pushed: number; pulled: number } | null } {
  const pushed = state.pushed + Math.max(0, delta.pushed);
  const pulled = state.pulled + Math.max(0, delta.pulled);
  if (state.lastAt === null || now - state.lastAt >= windowMs || now < state.lastAt) {
    return { state: { lastAt: now, pushed: 0, pulled: 0 }, emit: { pushed, pulled } };
  }
  return { state: { lastAt: state.lastAt, pushed, pulled }, emit: null };
}

/** Completed sessions worth a 'workout_finished' log: recent and not logged before. */
export function pickFinished(
  candidates: { id: string; endedAt: string | null }[], logged: string[], now: number, maxAgeMs: number = FINISHED_MAX_AGE_MS,
): string[] {
  const done = new Set(logged);
  const out: string[] = [];
  for (const c of candidates) {
    if (done.has(c.id)) continue;
    const t = c.endedAt ? Date.parse(c.endedAt) : NaN;
    if (Number.isNaN(t) || now - t > maxAgeMs) continue;
    done.add(c.id);
    out.push(c.id);
  }
  return out;
}

// ---------------------------------------------------------------- storage (best effort)

const memory = new Map<string, unknown>();

function load<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* private mode / quota / bad JSON: fall back to memory */
  }
  return (memory.get(key) as T | undefined) ?? fallback;
}

function save(key: string, value: unknown) {
  memory.set(key, value);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function fire(run: () => PromiseLike<unknown>) {
  try {
    void Promise.resolve(run()).then(undefined, () => {});
  } catch {
    /* never throw into sync */
  }
}

function appVersion(): string | undefined {
  return process.env.NEXT_PUBLIC_APP_VERSION || undefined;
}

// ---------------------------------------------------------------- reporters

export interface SyncErrorReport {
  message: string;
  code: string;
  table?: string;
  online: boolean;
}

/** Insert a sync failure into error_logs, at most once per 10 min per distinct message. */
export function reportSyncError(sb: SupabaseClient, r: SyncErrorReport, now = Date.now()): void {
  const message = truncate(r.message.trim() || "Unknown sync error", MAX_MESSAGE);
  const { allowed, next } = rateLimit(load<Record<string, number>>(KEY_ERRORS, {}), truncate(message, 200), now);
  save(KEY_ERRORS, next);
  if (!allowed) return;
  const metadata: Record<string, unknown> = { code: r.code, online: r.online };
  if (r.table) metadata.table = r.table;
  const v = appVersion();
  if (v) metadata.appVersion = v;
  fire(() => sb.from("error_logs").insert({ source: truncate("sync", MAX_SOURCE), message, metadata }));
}

/** Count a completed sync; logs 'sync_completed' at most once per hour per device. */
export function logSyncCompleted(sb: SupabaseClient, delta: { pushed: number; pulled: number }, now = Date.now()): void {
  const { state, emit } = accumulateSync(load<ActivityState>(KEY_ACTIVITY, { lastAt: null, pushed: 0, pulled: 0 }), delta, now);
  save(KEY_ACTIVITY, state);
  if (!emit) return;
  fire(() => sb.from("activity_logs").insert({ action: "sync_completed", metadata: emit }));
}

/** Log 'workout_finished' once per session that just uploaded as completed. */
export function logWorkoutsFinished(sb: SupabaseClient, sessions: { id: string; endedAt: string | null }[] | undefined, now = Date.now()): void {
  if (!sessions?.length) return;
  const logged = load<string[]>(KEY_FINISHED, []);
  const ids = pickFinished(sessions, logged, now);
  if (ids.length === 0) return;
  save(KEY_FINISHED, [...logged, ...ids].slice(-MAX_LOGGED_SESSIONS));
  for (const sessionId of ids) {
    fire(() => sb.from("activity_logs").insert({ action: "workout_finished", metadata: { sessionId } }));
  }
}
