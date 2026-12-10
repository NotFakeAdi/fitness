"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "./db";
import { standardGym } from "./gym";
import { repo } from "./repo";
import { DEFAULT_TZ, todayKey } from "./time";
import type { Settings } from "./types";

export function defaultSettings(now: string): Settings {
  return {
    id: "settings",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    rev: 1,
    // usesInhaler is explicit on new installs; rows without it are older installs (see settings-health.ts).
    profile: { name: null, birthDate: null, sex: null, heightCm: null, usesInhaler: false },
    weightUnit: "kg",
    massUnit: "g",
    timezone: DEFAULT_TZ,
    goals: { bodyweightKg: null, weeklyRatePct: null, phase: null },
    // Deliberately unset: the user supplies real targets later.
    nutritionTargets: { calories: null, protein: null, carbs: null, fat: null, fiber: null },
    rest: { mainSec: 180, compoundSec: 120, isolationSec: 90, autoStart: true, sound: true, vibrate: true },
    notifications: { restTimer: true, weighInReminder: false, inhalerReminder: true },
    appearance: { reducedMotion: "system" },
    measurementSites: ["waist", "chest", "arms", "thighs", "neck"],
    training: { showRirInput: true, showPrevious: true },
    // New installs get a standard commercial gym; rows without `gym` keep the owner's (lib/gym.ts).
    gym: standardGym("kg"),
  };
}

/** Live settings; undefined while loading. */
export function useSettings(): Settings | undefined {
  return useLiveQuery(() => getDb().settings.get("settings"), []);
}

export async function getSettings(): Promise<Settings> {
  const s = await getDb().settings.get("settings");
  return s ?? defaultSettings(new Date().toISOString());
}

export async function updateSettings(patch: Partial<Omit<Settings, "id">>) {
  return repo.update("settings", "settings", patch);
}

/** Today's date key in the user's timezone. */
export function useToday(): string {
  const s = useSettings();
  return todayKey(s?.timezone ?? DEFAULT_TZ);
}
