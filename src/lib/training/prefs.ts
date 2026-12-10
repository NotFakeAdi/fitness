import { getGym } from "@/lib/gym";
import type { Settings, WeightUnit } from "@/lib/types";
import { barWeightFor, type BarPreset } from "./loads";

/**
 * Safe readers for workout preferences. Settings rows written before these fields existed
 * simply lack them, so every reader falls back to a default. No Dexie migration needed.
 */

type MaybeSettings = Pick<Settings, "training" | "rest" | "notifications" | "gym"> | null | undefined;

const PRESETS: readonly BarPreset[] = ["standard", "womens", "ez", "custom"];

export interface GymPrefs {
  barPreset: BarPreset;
  /** Custom bar in kg; null when unset. */
  customBarKg: number | null;
}

export const DEFAULT_GYM_PREFS: GymPrefs = { barPreset: "standard", customBarKg: null };

export function gymPrefs(s: MaybeSettings): GymPrefs {
  const t = s?.training;
  const barPreset = t?.barPreset && PRESETS.includes(t.barPreset) ? t.barPreset : DEFAULT_GYM_PREFS.barPreset;
  const c = t?.customBarKg;
  const customBarKg = typeof c === "number" && Number.isFinite(c) && c >= 0 ? c : null;
  return { barPreset, customBarKg };
}

/** Bar weight in the display unit for the user's chosen preset ("standard" = the gym inventory's bar). */
export function barWeight(s: MaybeSettings, unit: WeightUnit): number {
  const g = gymPrefs(s);
  return barWeightFor(g.barPreset, unit, g.customBarKg, s ? getGym(s).barKg : null);
}

export interface WorkoutPrefs {
  wakeLock: boolean;
}

export function workoutPrefs(s: MaybeSettings): WorkoutPrefs {
  return { wakeLock: s?.training?.wakeLock ?? true };
}

export interface RestFeedbackPrefs {
  sound: boolean;
  vibrate: boolean;
}

/** Rest-timer feedback. Sound also respects the rest-timer notification switch (as before). */
export function restFeedbackPrefs(s: MaybeSettings): RestFeedbackPrefs {
  return {
    sound: (s?.rest?.sound ?? true) && (s?.notifications?.restTimer ?? true),
    vibrate: s?.rest?.vibrate ?? true,
  };
}

/** Patch for updateSettings / patchGroup("training", ...) that keeps the other training fields. */
export function trainingPatch(s: Pick<Settings, "training">, change: Partial<Settings["training"]>): Pick<Settings, "training"> {
  return { training: { ...s.training, ...change } };
}
