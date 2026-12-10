/**
 * Browser runtime for sync: auth state, scheduling (interval, online event,
 * debounced after local writes, visibility, unload), single-flight across tabs,
 * backoff after failures, and the status store. Data movement lives in
 * engine.ts (regular cycles) and first-sync.ts (an account's first sync on this
 * device); account ownership of pending changes lives in account.ts.
 */
import { liveQuery, type Subscription } from "dexie";
import type { User } from "@supabase/supabase-js";
import { bootstrap } from "../bootstrap";
import { getDb } from "../db";
import { LOCAL_OWNER, adoptLocalOps, heldSummary, setOwner, wipeLocalAccountData } from "./account";
import { getSupabase, isSyncConfigured, setKeepalive } from "./client";
import { backoffDelay, runSyncCycle, type PushResult } from "./engine";
import {
  firstSyncPreflight, runFirstSync, type FirstSyncChoice, type FirstSyncDecision, type FirstSyncPending,
} from "./first-sync";
import { META, deleteMetaPrefix, getDeviceId, getMeta, setMeta, type StoredError } from "./meta";
import { createSupabaseRemote, type SyncRemote } from "./remote";
import { getSyncSnapshot, setSyncSnapshot } from "./status";

const INTERVAL_MS = 30_000;
const WRITE_DEBOUNCE_MS = 2_500;
const LOCK_NAME = "dusk-sync";

let started = false;
let user: User | null = null;
let inflight: Promise<void> | null = null;
let rerun = false;
let failures = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastPending = 0;
const subs: Subscription[] = [];

export type SyncReason = "start" | "manual" | "interval" | "online" | "write" | "visible" | "auth" | "unload" | "resolve";

/** While the first-sync question is open, only these re-read the cloud (not every 30 s). */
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
  );
  if (isSyncConfigured()) {
    subs.push(liveQuery(heldView).subscribe({ next: (v) => setSyncSnapshot(v) }));
  }

  window.addEventListener("online", () => {
    setSyncSnapshot({ online: true });
    failures = 0;
    setSyncSnapshot({ retryAt: null });
    void syncNow("online", { force: true });
  });
  window.addEventListener("offline", () => setSyncSnapshot({ online: false }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow("visible");
    else flushOnUnload();
  });
  setInterval(() => void syncNow("interval"), INTERVAL_MS);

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

function scheduleSync(reason: SyncReason) {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNow(reason);
  }, WRITE_DEBOUNCE_MS);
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
  if (!opts.force && s.retryAt && Date.now() < s.retryAt) return Promise.resolve();
  if (!opts.force && reason === "interval" && s.pending === 0 && document.visibilityState === "hidden") return Promise.resolve();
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
  try {
    const deviceId = await getDeviceId();
    const remote = createSupabaseRemote(sb, u.id);
    let push: PushResult;
    if ((await getMeta<string>(META.userId)) !== u.id) {
      // Nothing uploads before this account's first sync step has run.
      if (pushOnly) return;
      const r = await firstSyncStep(remote, u.id, deviceId, reason);
      if (!r) return;
      push = r;
    } else {
      // Same account as last time: changes made while signed out are its own.
      await adoptLocalOps(u.id);
      ({ push } = await runSyncCycle(remote, { deviceId, pushOnly, owner: u.id }));
    }
    if (push.failed > 0) throw new Error(push.lastError ?? `${push.failed} change(s) could not be uploaded`);
    failures = 0;
    const at = new Date().toISOString();
    await setMeta(META.lastSyncedAt, at);
    await getDb().meta.delete(META.lastError);
    setSyncSnapshot({ lastSyncedAt: at, lastError: null, lastErrorAt: null, retryAt: null });
  } catch (e) {
    failures++;
    const message = e instanceof Error ? e.message : String(e);
    const at = new Date().toISOString();
    await setMeta(META.lastError, { message, at } satisfies StoredError).catch(() => {});
    setSyncSnapshot({ lastError: message, lastErrorAt: at, retryAt: Date.now() + backoffDelay(failures) });
  } finally {
    setSyncSnapshot({ running: false });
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

function redirectUrl() {
  return `${window.location.origin}/profile/data`;
}

export async function signInWithMagicLink(email: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Cloud sync is not configured.");
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw error;
}

export async function signInWithPassword(email: string, password: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Cloud sync is not configured.");
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** Returns true when the account needs email confirmation before signing in. */
export async function signUpWithPassword(email: string, password: string): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) throw new Error("Cloud sync is not configured.");
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw error;
  return !data.session;
}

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
