/**
 * Browser runtime for sync: auth state, scheduling (interval, online event,
 * debounced after local writes, visibility, unload), single-flight across tabs,
 * backoff after failures, and the status store. Data movement lives in engine.ts.
 */
import { liveQuery, type Subscription } from "dexie";
import type { User } from "@supabase/supabase-js";
import { bootstrap } from "../bootstrap";
import { getDb } from "../db";
import { getSupabase, isSyncConfigured, setKeepalive } from "./client";
import { backoffDelay, runSyncCycle } from "./engine";
import { META, deleteMetaPrefix, getDeviceId, getMeta, setMeta, type StoredError } from "./meta";
import { createSupabaseRemote } from "./remote";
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

/** Start the runtime once per page. Safe to call repeatedly. */
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  setSyncSnapshot({ configured: isSyncConfigured(), online: navigator.onLine });
  init().catch((e) => {
    setSyncSnapshot({ lastError: e instanceof Error ? e.message : String(e), lastErrorAt: new Date().toISOString() });
  });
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
  user = u;
  if (u) {
    const prev = await getMeta<string>(META.userId);
    if (prev && prev !== u.id) {
      // A different account on this device: pull its data from scratch and
      // drop conflict state that belonged to the previous account.
      await deleteMetaPrefix(META.cursorPrefix);
      await deleteMetaPrefix(META.conflictPrefix);
      await deleteMetaPrefix(META.resolvedPrefix);
    }
    if (prev !== u.id) await setMeta(META.userId, u.id);
  }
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
  inflight = withLock(() => cycle(opts.pushOnly === true)).finally(() => {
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

async function cycle(pushOnly: boolean) {
  const sb = getSupabase();
  if (!sb || !user) return;
  if (!navigator.onLine) {
    setSyncSnapshot({ online: false });
    return;
  }
  setSyncSnapshot({ running: true, online: true });
  try {
    const deviceId = await getDeviceId();
    const remote = createSupabaseRemote(sb, user.id);
    const { push } = await runSyncCycle(remote, { deviceId, pushOnly });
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

export async function signOut() {
  const sb = getSupabase();
  if (!sb) return;
  // Try to upload pending changes first; signing out never deletes local data.
  await syncNow("manual", { force: true, pushOnly: true }).catch(() => {});
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}
