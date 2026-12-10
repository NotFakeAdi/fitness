/** Small localStorage helpers that never throw (private mode, blocked storage). */
export function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the state just isn't remembered.
  }
}

export const KEYS = {
  broadcastDismissed: "dusk:broadcast-dismissed",
  installDismissedAt: "dusk:install-dismissed-at",
  feedbackDraft: "dusk:feedback-draft",
  feedbackSentAt: "dusk:feedback-sent-at",
} as const;

/** Minimum gap between two feedback sends from this browser (the database also caps 20 a day per user). */
export const FEEDBACK_COOLDOWN_MS = 30_000;

/** Milliseconds left before another feedback message may be sent (0 = now). */
export function feedbackCooldownLeft(now = Date.now()): number {
  const last = Number(readLocal(KEYS.feedbackSentAt));
  if (!Number.isFinite(last) || last <= 0 || last > now) return 0;
  return Math.max(0, FEEDBACK_COOLDOWN_MS - (now - last));
}

/** True when the app runs as an installed PWA (home-screen app). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true;
}
