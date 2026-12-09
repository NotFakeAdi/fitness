"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import type { BodyweightEntry, DateKey, Program } from "@/lib/types";

/** Latest non-deleted weigh-in. undefined = loading, null = none yet. */
export function useLatestBodyweight(): BodyweightEntry | null | undefined {
  return useLiveQuery(
    async () => (await getDb().bodyweights.orderBy("measuredAt").reverse().filter((r) => !r.deletedAt).first()) ?? null,
    [],
  );
}

/** The active programme. undefined = loading, null = none. */
export function useActiveProgram(): Program | null | undefined {
  return useLiveQuery(
    async () => (await getDb().programs.filter((p) => p.active && !p.deletedAt).first()) ?? null,
    [],
  );
}

/** Number of non-deleted measurement entries per site. */
export function useMeasurementCounts(): Record<string, number> | undefined {
  return useLiveQuery(async () => {
    const out: Record<string, number> = {};
    await getDb().measurements.each((m) => {
      if (m.deletedAt) return;
      const k = m.site.toLowerCase();
      out[k] = (out[k] ?? 0) + 1;
    });
    return out;
  }, []);
}

/** Whole years between a birth date and today (both YYYY-MM-DD). */
export function ageOn(birth: DateKey, today: DateKey): number | null {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!by || !bm || !bd) return null;
  const age = ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
  return age >= 0 && age < 130 ? age : null;
}

export function cmToFtIn(cm: number) {
  const totalIn = cm / 2.54;
  let ft = Math.floor(totalIn / 12);
  let inches = Math.round(totalIn - ft * 12);
  if (inches === 12) { ft += 1; inches = 0; }
  return `${ft} ft ${inches} in`;
}

export function mmss(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ------------------------------------------------------------------ media queries

export function useMediaQuery(query: string): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// ------------------------------------------------------------------ clock

let nowValue = 0;
const nowListeners = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | null = null;

/** Current time (ms), refreshed every 30 s. Shared by all subscribers. */
export function useNow(): number {
  return React.useSyncExternalStore(
    (cb) => {
      nowListeners.add(cb);
      if (!nowTimer) {
        nowTimer = setInterval(() => { nowValue = Date.now(); nowListeners.forEach((l) => l()); }, 30_000);
      }
      return () => {
        nowListeners.delete(cb);
        if (nowListeners.size === 0 && nowTimer) { clearInterval(nowTimer); nowTimer = null; }
      };
    },
    () => (nowValue ||= Date.now()),
    () => 0,
  );
}

// ------------------------------------------------------------------ notifications

export type NotifyState = NotificationPermission | "unsupported";

export function readNotifyState(): NotifyState {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/** Browser notification permission, kept current if the user changes it in site settings. */
export function useNotificationPermission(): [NotifyState, () => Promise<NotifyState>] {
  const [state, setState] = React.useState<NotifyState>(readNotifyState);
  React.useEffect(() => {
    if (!("permissions" in navigator) || state === "unsupported") return;
    let status: PermissionStatus | null = null;
    const onChange = () => setState(readNotifyState());
    navigator.permissions
      .query({ name: "notifications" as PermissionName })
      .then((s) => { status = s; s.addEventListener("change", onChange); })
      .catch(() => undefined);
    return () => status?.removeEventListener("change", onChange);
  }, [state]);
  const request = React.useCallback(async (): Promise<NotifyState> => {
    if (readNotifyState() === "unsupported") return "unsupported";
    try {
      const r = await Notification.requestPermission();
      setState(r);
      return r;
    } catch {
      const r = readNotifyState();
      setState(r);
      return r;
    }
  }, []);
  return [state, request];
}

/** Shows a real system notification (via the service worker when there is one). */
export async function showTestNotification() {
  const title = "Notifications are working";
  const options: NotificationOptions = { body: "Test notification. System alerts from this app will look like this.", tag: "test-notification" };
  const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification(title, options);
  else new Notification(title, options);
}
