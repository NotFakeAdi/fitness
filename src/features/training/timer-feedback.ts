"use client";

/**
 * Rest-timer feedback: a short vibration and a soft two-tone chime made with the
 * Web Audio API (no audio files, works offline). Everything fails silently.
 *
 * Browsers only allow audio after a user gesture, so call primeAudio() from a tap
 * (e.g. "Complete set" / "Start rest") to create and unlock the shared AudioContext;
 * the chime at 0:00 can then play even though no gesture triggered it.
 */

type Ctor = typeof AudioContext;

let ctx: AudioContext | null = null;

function audioCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext ?? null;
}

function getContext(): AudioContext | null {
  if (ctx && ctx.state !== "closed") return ctx;
  const C = audioCtor();
  if (!C) return null;
  try {
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Whether the Web Audio API exists here (the chime can play). */
export const audioSupported = (): boolean => audioCtor() !== null;

/** Whether this device can vibrate (most Android browsers; not iOS Safari). */
export const vibrationSupported = (): boolean => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

/** Create / resume the AudioContext. Call inside a user-gesture handler. Safe to call often. */
export function primeAudio(): void {
  try {
    const c = getContext();
    if (c && c.state === "suspended") void c.resume().catch(() => {});
  } catch {
    /* ignore */
  }
}

function tone(c: AudioContext, at: number, freq: number, peak: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  const t = c.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.025); // soft attack
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); // gentle decay
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.36);
  o.onended = () => {
    o.disconnect();
    g.disconnect();
  };
}

/** Soft two-note chime (A5 → D6). */
export function playChime(gain = 0.25): void {
  try {
    const c = getContext();
    if (!c) return;
    const play = () => {
      tone(c, 0, 880, gain);
      tone(c, 0.18, 1174.66, gain * 0.85);
    };
    if (c.state === "suspended") void c.resume().then(play, () => {});
    else play();
  } catch {
    /* audio blocked: ignore */
  }
}

/** Vibrate briefly when the device supports it. */
export function vibrateDone(pattern: number[] = [120, 60, 120]): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}

/** Fire when a rest timer reaches 0. Pass prefs from restFeedbackPrefs(settings). */
export function restDoneFeedback({ sound, vibrate }: { sound: boolean; vibrate: boolean }): void {
  if (vibrate) vibrateDone();
  if (sound) playChime();
}
