"use client";
import * as React from "react";

/** Minimal Screen Wake Lock typing (not in every TS DOM lib version). */
interface WakeLockSentinelLike extends EventTarget {
  readonly released: boolean;
  release(): Promise<void>;
}
interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

function getWakeLock(): WakeLockLike | null {
  if (typeof navigator === "undefined") return null;
  const wl = (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
  return wl && typeof wl.request === "function" ? wl : null;
}

const subscribeNoop = () => () => {};

/** Whether this browser offers the Screen Wake Lock API. false during SSR / hydration. */
export function useWakeLockSupported(): boolean {
  return React.useSyncExternalStore(subscribeNoop, () => getWakeLock() !== null, () => false);
}

/**
 * Keep the screen on while `enabled`. Re-acquires when the page becomes visible again
 * (browsers drop the lock when the tab is hidden), releases on disable / unmount,
 * and fails silently when unsupported or denied (low battery, permissions policy, iOS < 16.4).
 */
export function useWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const supported = useWakeLockSupported();
  const [active, setActive] = React.useState(false);

  React.useEffect(() => {
    const wl = getWakeLock();
    if (!enabled || !wl) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    let pending = false;

    const onRelease = () => {
      if (!cancelled) setActive(false);
    };

    const acquire = async () => {
      if (cancelled || pending || document.visibilityState !== "visible") return;
      if (sentinel && !sentinel.released) return;
      pending = true;
      try {
        const s = await wl.request("screen");
        if (cancelled) {
          void s.release().catch(() => {});
          return;
        }
        sentinel = s;
        s.addEventListener("release", onRelease);
        setActive(true);
      } catch {
        /* unsupported / denied: stay inactive */
        if (!cancelled) setActive(false);
      } finally {
        pending = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      const s = sentinel;
      sentinel = null;
      if (s) {
        s.removeEventListener("release", onRelease);
        if (!s.released) void s.release().catch(() => {});
      }
      setActive(false);
    };
  }, [enabled]);

  return { supported, active: enabled && active };
}
