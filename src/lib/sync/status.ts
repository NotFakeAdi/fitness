import * as React from "react";
import type { FirstSyncPreflight } from "./first-sync";

export type SyncState = "local-only" | "needs-decision" | "offline" | "syncing" | "synced" | "error" | "conflicts";

export interface SyncSnapshot {
  /** Both NEXT_PUBLIC_SUPABASE_* env vars are present. */
  configured: boolean;
  /** Auth has been checked at least once (avoids flashing "signed out"). */
  authChecked: boolean;
  userId: string | null;
  email: string | null;
  online: boolean;
  running: boolean;
  /** Outbox ops waiting to be pushed. */
  pending: number;
  conflicts: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  /** When the next automatic retry is allowed after failures (ms epoch), or null. */
  retryAt: number | null;
  /**
   * First sync of this account on this device is paused: both this device and
   * the cloud hold data and the user must choose how to combine them.
   */
  firstSync: FirstSyncPreflight | null;
  /** Queued changes that belong to another account (never uploaded to this one). */
  held: number;
  /** Emails (or ids) of the accounts those held changes belong to. */
  heldAccounts: string[];
  /** Changes made while signed out, waiting for an account. */
  localWaiting: number;
}

const initial: SyncSnapshot = {
  configured: false,
  authChecked: false,
  userId: null,
  email: null,
  online: true,
  running: false,
  pending: 0,
  conflicts: 0,
  lastSyncedAt: null,
  lastError: null,
  lastErrorAt: null,
  retryAt: null,
  firstSync: null,
  held: 0,
  heldAccounts: [],
  localWaiting: 0,
};

let snap: SyncSnapshot = initial;
const listeners = new Set<() => void>();

export function getSyncSnapshot(): SyncSnapshot {
  return snap;
}

export function setSyncSnapshot(patch: Partial<SyncSnapshot>) {
  let changed = false;
  for (const k of Object.keys(patch) as (keyof SyncSnapshot)[]) {
    if (snap[k] !== patch[k]) changed = true;
  }
  if (!changed) return;
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
}

export function subscribeSync(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Derived state. Honest by construction: anything that is not a signed-in,
 * configured session is "local-only" (data on this device, not backed up).
 */
export function deriveState(s: SyncSnapshot): SyncState {
  if (!s.configured || !s.userId) return "local-only";
  if (s.firstSync) return "needs-decision";
  if (s.conflicts > 0) return "conflicts";
  if (!s.online) return "offline";
  if (s.running) return "syncing";
  if (s.lastError) return "error";
  return "synced";
}

export interface SyncStatus extends SyncSnapshot {
  state: SyncState;
}

/** Live sync status for components. */
export function useSyncStatus(): SyncStatus {
  const s = React.useSyncExternalStore(subscribeSync, getSyncSnapshot, () => initial);
  return React.useMemo(() => ({ ...s, state: deriveState(s) }), [s]);
}

/** "just now", "2 min ago", "3 h ago", "4 Dec". */
export function relativeTime(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "never";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(t));
}

/** Re-render every `ms` (for relative timestamps). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
