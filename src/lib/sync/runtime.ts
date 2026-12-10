/**
 * Browser runtime for sync: auth state, scheduling, single-flight across tabs,
 * backoff after failures, and the status store. Triggers (see schedule.ts for
 * the numbers, tuned for the Supabase free tier): app start, sign-in, the
 * `online` event and "Sync now" run at once; local writes are coalesced
 * (5 s quiet, 60 s max wait); a finished workout syncs after 1 s; tab visible
 * again at most once per 60 s; a 5 min interval that only runs while the tab
 * is visible; one retry timer after failures (backoff 2 s .. 15 min); a
 * push-only flush when the tab hides. Best-effort telemetry: telemetry.ts. Data movement lives in
 * engine.ts (regular cycles) and first-sync.ts (an account's first sync on this
 * device); account ownership of pending changes lives in account.ts.
 */
import { liveQuery, type Subscription } from "dexie";
import type { User } from "@supabase/supabase-js";
import { bootstrap } from "../bootstrap";
import { getDb } from "../db";
import { LOCAL_OWNER, adoptLocalOps, heldSummary, setOwner, wipeLocalAccountData } from "./account";
import { getSupabase, isSyncConfigured, setKeepalive } from "./client";
import { runSyncCycle, type PushResult } from "./engine";
import {
  firstSyncPreflight, runFirstSync, type FirstSyncChoice, type FirstSyncDecision, type FirstSyncPending,
} from "./first-sync";
import { META, deleteMetaPrefix, getDeviceId, getMeta, setMeta, type StoredError } from "./meta";
import { createSupabaseRemote, isNetworkError, type SyncRemote } from "./remote";
import { SYNC_POLICY, backoffDelay, debounceDelay, shouldAutoSync, type SyncReason } from "./schedule";
import { logSyncCompleted, logWorkoutsFinished, reportSyncError } from "./telemetry";
import { getSyncSnapshot, setSyncSnapshot } from "./status";

const LOCK_NAME = "dusk-sync";

let started = false;
let user: User | null = null;
let inflight: Promise<void> | null = null;
let rerun = false;
let failures = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let burst: { startedAt: number; quietMs: number; reason: SyncReason } | null = null;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let lastAttemptAt: number | null = null;
let lastPending = 0;
let lastCompleted: number | null = null;
const subs: Subscription[] = [];

export type { SyncReason };

/** While the first-sync question is open, only these re-read the cloud (not on every trigger). */
const RECHECK_REASONS = new Set<SyncReason>(["start", "manual", "auth", "online"]);

/** Start the runtime once per page. Safe to call repeatedly. */
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  setSyncSnapshot({ configured: isSyncConfigured(), online: navigator.onLine });
  init().catch((e) => {
    setSyncSnapshot({ lastError: e instanceof Error ? e.message : String(e), lastErrorAt: new Date().toISOString() });
  });
}

/** Held changes (other accounts / signed out) for the status store. Reads only Dexie, so liveQuery tracks it. */
async function heldView() {
  const h = await heldSummary();
  const heldAccounts = await Promise.all(h.owners.map(async (id) => (await getMeta<string>(META.accountEmail(id))) ?? "another account"));
  return { held: h.held, heldAccounts, localWaiting: h.local };
}

async function init() {
  await bootstrap();
  const db = getDb();

  const [lastSyncedAt, lastErr] = await Promise.all([getMeta<string>(META.lastSyncedAt), getMeta<StoredError>(META.lastError)]);
  setSyncSnapshot({ lastSyncedAt: lastSyncedAt ?? null, lastError: lastErr?.message ?? null, lastErrorAt: lastErr?.at ?? null });

  // Live counts. Growth of the outbox = a local write happened -> debounced sync.
  subs.push(
    liveQuery(() => db.outbox.count()).subscribe({
      next: (n) => {
        const grew = n > lastPending;
        lastPending = n;
        setSyncSnapshot({ pending: n });
        if (grew) scheduleSync("write");
      },
    }),
    liveQuery(() => db.meta.where("key").startsWith(META.conflictPrefix).count()).subscribe({
      next: (n) => setSyncSnapshot({ conflicts: n }),
    }),
    // A workout was just finished: sync it promptly (first emission is the baseline).
    liveQuery(() => db.sessions.where("status").equals("completed").count()).subscribe({
      next: (n) => {
        const grew = lastCompleted !== null && n > lastCompleted;
        lastCompleted = n;
        if (grew) scheduleSync("finish", SYNC_POLICY.finishDebounceMs);
      },
    }),
  );
  if (isSyncConfigured()) {
    subs.push(liveQuery(heldView).subscribe({ next: (v) => setSyncSnapshot(v) }));
  }

  window.addEventListener("online", () => {
    setSyncSnapshot({ online: true });
    failures = 0;
    clearRetry();
    setSyncSnapshot({ retryAt: null });
    void syncNow("online", { force: true });
  });
  window.addEventListener("offline", () => setSyncSnapshot({ online: false }));
  document.addEventListener("visibilitychange", () => {
    const visible = document.visibilityState === "visible";
    setIntervalActive(visible);
    if (visible) void syncNow("visible");
    else flushOnUnload();
  });
  setIntervalActive(document.visibilityState === "visible");

  const sb = getSupabase();
  if (!sb) {
    setSyncSnapshot({ authChecked: true });
    return;
  }
  const { data } = await sb.auth.getSession();
  await setUser(data.session?.user ?? null);
  sb.auth.onAuthStateChange((_event, session) => {
    // Do not await Supabase calls inside this callback (it can deadlock); defer.
    setTimeout(() => {
      void setUser(session?.user ?? null).then(() => {
        if (session?.user) void syncNow("auth", { force: true });
      });
    }, 0);
  });
  void syncNow("start", { force: true });
}

async function setUser(u: User | null) {
  // No cycle may run for the outgoing account while ownership changes hands.
  if (user && user.id !== u?.id) user = null;
  // Hand pending changes over first: untagged ops are stamped with the
  // outgoing owner, so they can never leak into the incoming account.
  await setOwner(u?.id ?? LOCAL_OWNER);
  if (u) {
    const prev = await getMeta<string>(META.userId);
    if (prev && prev !== u.id) {
      // A different account than the one this device last synced with: its
      // first sync reads everything from scratch, and conflict state of the
      // previous account is dropped (its pending changes stay queued for it).
      await deleteMetaPrefix(META.cursorPrefix);
      await deleteMetaPrefix(META.conflictPrefix);
      await deleteMetaPrefix(META.resolvedPrefix);
    }
    if (u.email) await setMeta(META.accountEmail(u.id), u.email);
  }
  user = u;
  const s = getSyncSnapshot();
  if (s.firstSync && s.firstSync.userId !== u?.id) setSyncSnapshot({ firstSync: null });
  setSyncSnapshot({ authChecked: true, userId: u?.id ?? null, email: u?.email ?? null });
}

/** Background pull timer: runs only while the tab is visible. */
function setIntervalActive(on: boolean) {
  if (on && !intervalTimer) intervalTimer = setInterval(() => void syncNow("interval"), SYNC_POLICY.intervalMs);
  else if (!on && intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }
}

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

/** One pending retry after a failure, when its backoff ends. */
function scheduleRetry(delay: number) {
  clearRetry();
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void syncNow("retry");
  }, delay);
}

/**
 * Debounced, coalesced sync: every call restarts the quiet period, but a burst
 * fires no later than SYNC_POLICY.writeMaxWaitMs after its first call. The
 * shortest quiet period asked for within a burst wins (a finished workout).
 */
function scheduleSync(reason: SyncReason, quietMs: number = SYNC_POLICY.writeDebounceMs) {
  const now = Date.now();
  if (!burst) burst = { startedAt: now, quietMs, reason };
  else if (quietMs < burst.quietMs) burst = { ...burst, quietMs, reason };
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const r = burst?.reason ?? reason;
    debounceTimer = null;
    burst = null;
    void syncNow(r);
  }, debounceDelay(burst.startedAt, now, burst.quietMs));
}

/** Ask for a sync from UI code (e.g. after resolving a conflict). */
export function requestSync(reason: SyncReason = "manual") {
  scheduleSync(reason);
}

/**
 * Run a sync cycle now. Automatic triggers respect the failure backoff;
 * `force` (Sync now button, online event, sign-in) skips it.
 */
export function syncNow(reason: SyncReason = "manual", opts: { force?: boolean; pushOnly?: boolean } = {}): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const s = getSyncSnapshot();
  if (!s.configured || !user) return Promise.resolve();
  const gate = {
    reason, force: opts.force === true, now: Date.now(), retryAt: s.retryAt,
    hidden: document.visibilityState === "hidden", pending: s.pending, lastAttemptAt,
  };
  if (!shouldAutoSync(gate)) return Promise.resolve();
  if (inflight) {
    rerun = true;
    return inflight;
  }
  inflight = withLock(() => cycle(reason, opts.pushOnly === true)).finally(() => {
    inflight = null;
    if (rerun) {
      rerun = false;
      scheduleSync("write");
    }
  });
  return inflight;
}

async function withLock(fn: () => Promise<void>) {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks?.request) return fn();
  // Another tab already syncing: skip, it will cover this data too.
  await locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
    if (lock) await fn();
  });
}

/**
 * First sync of `uid` on this device. Returns null while the user still has to
 * choose (sync stays paused: nothing is pulled into or pushed from this device).
 */
async function firstSyncStep(remote: SyncRemote, uid: string, deviceId: string, reason: SyncReason): Promise<PushResult | null> {
  const previousUserId = (await getMeta<string>(META.userId)) ?? null;
  const pending = await getMeta<FirstSyncPending>(META.firstSyncPending(uid));
  let choice: FirstSyncChoice = "merge";
  let recorded: FirstSyncDecision["choice"] = "auto";
  let removeLocalOnly = false;
  let totals: { localTotal?: number; remoteTotal?: number } = {};
  if (pending) {
    choice = pending.choice;
    recorded = pending.choice;
    removeLocalOnly = pending.removeLocalOnly;
  } else {
    const open = getSyncSnapshot().firstSync;
    if (open?.userId === uid && !RECHECK_REASONS.has(reason)) return null;
    const pf = await firstSyncPreflight(remote, { userId: uid, previousUserId });
    if (user?.id !== uid) return null; // signed out meanwhile
    if (pf.needsDecision) {
      const previousAccount = pf.previousUserId ? ((await getMeta<string>(META.accountEmail(pf.previousUserId))) ?? null) : null;
      setSyncSnapshot({ firstSync: { ...pf, previousAccount } });
      return null;
    }
    totals = { localTotal: pf.localTotal, remoteTotal: pf.remoteTotal };
  }

  const res = await runFirstSync(remote, { deviceId, userId: uid, choice, removeLocalOnly, previousUserId });
  const db = getDb();
  const decision: FirstSyncDecision = { choice: recorded, removeLocalOnly, at: new Date().toISOString(), ...totals };
  await db.transaction("rw", db.meta, async () => {
    await db.meta.put({ key: META.firstSync(uid), value: decision });
    await db.meta.put({ key: META.userId, value: uid });
    await db.meta.delete(META.firstSyncPending(uid));
  });
  setSyncSnapshot({ firstSync: null });
  return res.push;
}

async function cycle(reason: SyncReason, pushOnly: boolean) {
  const sb = getSupabase();
  const u = user;
  if (!sb || !u) return;
  if (!navigator.onLine) {
    setSyncSnapshot({ online: false });
    return;
  }
  setSyncSnapshot({ running: true, online: true });
  lastAttemptAt = Date.now();
  let push: PushResult | null = null;
  try {
    const deviceId = await getDeviceId();
    const remote = createSupabaseRemote(sb, u.id);
    let pulled = 0;
    if ((await getMeta<string>(META.userId)) !== u.id) {
      // Nothing uploads before this account's first sync step has run.
      if (pushOnly) return;
      const r = await firstSyncStep(remote, u.id, deviceId, reason);
      if (!r) return;
      push = r;
    } else {
      // Same account as last time: changes made while signed out are its own.
      await adoptLocalOps(u.id);
      const res = await runSyncCycle(remote, { deviceId, pushOnly, owner: u.id });
      push = res.push;
      pulled = res.pull.applied;
    }
    if (user?.id === u.id) logWorkoutsFinished(sb, push.completedSessions);
    if (push.failed > 0) throw new Error(push.lastError ?? `${push.failed} change(s) could not be uploaded`);
    failures = 0;
    clearRetry();
    const at = new Date().toISOString();
    await setMeta(META.lastSyncedAt, at);
    await getDb().meta.delete(META.lastError);
    setSyncSnapshot({ lastSyncedAt: at, lastError: null, lastErrorAt: null, retryAt: null });
    if (user?.id === u.id) logSyncCompleted(sb, { pushed: push.pushed, pulled });
  } catch (e) {
    failures++;
    const message = e instanceof Error ? e.message : String(e);
    const at = new Date().toISOString();
    await setMeta(META.lastError, { message, at } satisfies StoredError).catch(() => {});
    const delay = backoffDelay(failures);
    setSyncSnapshot({ lastError: message, lastErrorAt: at, retryAt: Date.now() + delay });
    scheduleRetry(delay);
    reportFailure(sb, u.id, e, push);
  } finally {
    setSyncSnapshot({ running: false });
  }
}

/**
 * Report an unexpected failure (best effort, rate-limited in telemetry.ts).
 * Network trouble is expected on mobile and is not reported.
 */
function reportFailure(sb: NonNullable<ReturnType<typeof getSupabase>>, uid: string, e: unknown, push: PushResult | null) {
  try {
    if (user?.id !== uid || !navigator.onLine) return;
    if (push?.offline || (!push && isNetworkError(e))) return;
    const raw = (e as { code?: unknown } | null)?.code;
    const code = push && push.failed > 0 ? "push_failed" : typeof raw === "string" && raw ? raw : "sync_error";
    reportSyncError(sb, {
      message: e instanceof Error ? e.message : String(e),
      code,
      table: push?.lastErrorTable,
      online: navigator.onLine,
    });
  } catch {
    /* never let reporting affect sync */
  }
}

/** Last-chance push when the page is hidden or unloading (keepalive requests). */
export function flushOnUnload() {
  const s = getSyncSnapshot();
  if (!s.configured || !user || s.pending === 0) return;
  setKeepalive(true);
  void syncNow("unload", { force: true, pushOnly: true }).finally(() => setKeepalive(false));
}

// ---------------------------------------------------------------- first sync choice

/**
 * Answer the first-sync question for the signed-in account. The choice is
 * stored before anything moves, so it is applied (and retried after a failure
 * or a reload) without asking again.
 */
export async function chooseFirstSync(choice: FirstSyncChoice, opts: { removeLocalOnly?: boolean } = {}): Promise<void> {
  const u = user;
  if (!u) throw new Error("Not signed in.");
  const pending: FirstSyncPending = { choice, removeLocalOnly: choice === "keep-cloud" && opts.removeLocalOnly === true };
  await setMeta(META.firstSyncPending(u.id), pending);
  setSyncSnapshot({ firstSync: null });
  await syncNow("manual", { force: true });
  // A cycle that was already running did not see the choice yet: run again.
  if (user?.id === u.id && (await getMeta(META.firstSyncPending(u.id)))) await syncNow("manual", { force: true });
}

// ---------------------------------------------------------------- auth actions

// Sign-in is Google OAuth on /login (src/features/auth/login-card.tsx).

export interface SignOutOptions {
  /**
   * false (default): keep everything on this device. Changes that have not
   * uploaded stay queued for this account and upload when it signs in again.
   * true: remove synced data, pending changes, cursors and account state from
   * this device; reference data is re-seeded on the next app start (reload).
   */
  removeLocalData?: boolean;
  /** With removeLocalData: also delete progress photos (never synced). Default false. */
  includePhotos?: boolean;
}

export async function signOut(opts: SignOutOptions = {}) {
  const sb = getSupabase();
  if (!sb) return;
  // Try to upload pending changes first.
  await syncNow("manual", { force: true, pushOnly: true }).catch(() => {});
  const { error } = await sb.auth.signOut();
  if (error) throw error;
  // Hand over ownership now (the auth event repeats this harmlessly), then let
  // any running cycle finish before touching data.
  await setUser(null);
  if (inflight) await inflight.catch(() => {});
  if (opts.removeLocalData) {
    await wipeLocalAccountData({ includePhotos: opts.includePhotos === true });
    setSyncSnapshot({ lastSyncedAt: null, lastError: null, lastErrorAt: null, retryAt: null, firstSync: null });
  }
}
