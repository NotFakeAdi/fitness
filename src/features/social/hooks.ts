"use client";
import * as React from "react";
import { useSyncStatus } from "@/lib/sync";
import { getMyProfile, SocialError, type MyProfile } from "@/lib/social";

export type SocialGate = "not_configured" | "checking" | "signed_out" | "offline" | "ready";

/** Can social features run right now? Based on the sync status store (no extra requests). */
export function useSocialGate(): { gate: SocialGate; userId: string | null } {
  const s = useSyncStatus();
  if (!s.configured) return { gate: "not_configured", userId: null };
  if (!s.authChecked) return { gate: "checking", userId: null };
  if (!s.userId) return { gate: "signed_out", userId: null };
  if (!s.online) return { gate: "offline", userId: s.userId };
  return { gate: "ready", userId: s.userId };
}

interface RemoteState<T> { key: string; data: T | null; error: SocialError | null }

/**
 * Load remote data for `key` (null = don't load). `reload()` refetches and keeps
 * the previous data on screen meanwhile; data from a different key is never shown.
 */
export function useRemote<T>(key: string | null, load: () => Promise<T>) {
  const [nonce, setNonce] = React.useState(0);
  const [state, setState] = React.useState<RemoteState<T> | null>(null);
  const loadRef = React.useRef(load);
  React.useEffect(() => {
    loadRef.current = load;
  });

  const fullKey = key === null ? null : `${key}#${nonce}`;
  React.useEffect(() => {
    if (fullKey === null) return;
    let alive = true;
    loadRef.current().then(
      (data) => {
        if (alive) setState({ key: fullKey, data, error: null });
      },
      (e: unknown) => {
        if (!alive) return;
        const error = e instanceof SocialError ? e : new SocialError(e instanceof Error ? e.message : String(e));
        setState((prev) => ({ key: fullKey, data: prev && prev.key.startsWith(`${key}#`) ? prev.data : null, error }));
      },
    );
    return () => {
      alive = false;
    };
  }, [fullKey, key]);

  const sameKey = state !== null && key !== null && state.key.startsWith(`${key}#`);
  const reload = React.useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: sameKey ? state.data : null,
    error: sameKey && state.key === fullKey ? state.error : null,
    loading: fullKey !== null && state?.key !== fullKey,
    /** True until the first result (data or error) for this key arrives. */
    initialLoading: fullKey !== null && !sameKey,
    reload,
  };
}

/** Run `cb` every `ms` while the tab is visible (and once when it becomes visible again). */
export function useVisibleInterval(cb: () => void, ms: number, enabled = true) {
  const cbRef = React.useRef(cb);
  React.useEffect(() => {
    cbRef.current = cb;
  });
  React.useEffect(() => {
    if (!enabled) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id === null) id = setInterval(() => cbRef.current(), ms);
    };
    const stop = () => {
      if (id !== null) clearInterval(id);
      id = null;
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        cbRef.current();
        start();
      } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms, enabled]);
}

// Bumped after a claim so every mounted useMyProfile() refetches.
let profileVersion = 0;
const profileListeners = new Set<() => void>();
export function bumpMyProfile() {
  profileVersion++;
  profileListeners.forEach((l) => l());
}
const subscribeProfile = (cb: () => void) => {
  profileListeners.add(cb);
  return () => {
    profileListeners.delete(cb);
  };
};

/** My username / display name (null while loading or signed out). */
export function useMyProfile() {
  const { gate, userId } = useSocialGate();
  const version = React.useSyncExternalStore(subscribeProfile, () => profileVersion, () => 0);
  const r = useRemote<MyProfile | null>(gate === "ready" && userId ? `me:${userId}:${version}` : null, getMyProfile);
  return { ...r, gate, profile: r.data };
}

/** Debounced value. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
