import type { CardioEntry } from "../../types";

/**
 * Activity names. Mirrors src/lib/import/health.ts (Health export import) so a workout
 * reaching Dusk through the bridge looks exactly like one from an export:
 * same strength names, same cardio types, same externalId scheme
 * `health:HKWorkoutActivityType<Name>|<start>`.
 */

const P = "HKWorkoutActivityType";

/** Normalised key: "Traditional Strength Training" / "HKWorkoutActivityTypeTraditionalStrengthTraining" -> "traditionalstrengthtraining". */
export function activityKey(activity: string): string {
  return activity.replace(new RegExp(`^${P}`), "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const STRENGTH: Record<string, string> = {
  traditionalstrengthtraining: "Strength training",
  functionalstrengthtraining: "Functional strength",
  coretraining: "Core training",
  strengthtraining: "Strength training",
};

const CARDIO: Record<string, CardioEntry["type"]> = {
  walking: "walk",
  running: "run",
  cycling: "bike",
  elliptical: "elliptical",
  stairclimbing: "stair master",
  stairs: "stair master",
  stairstepper: "stair master",
  highintensityintervaltraining: "intervals",
  hiit: "intervals",
};

export const isStrengthActivity = (activity: string) => activityKey(activity) in STRENGTH;
export const strengthName = (activity: string) => STRENGTH[activityKey(activity)] ?? "Strength training";
export const cardioTypeForActivity = (activity: string): CardioEntry["type"] => CARDIO[activityKey(activity)] ?? "other";

/** "Traditional Strength Training" -> "HKWorkoutActivityTypeTraditionalStrengthTraining". */
export function hkActivityType(activity: string): string {
  const raw = activity.trim();
  if (raw.startsWith(P)) return raw;
  if (activityKey(raw) === "hiit") return `${P}HighIntensityIntervalTraining`;
  const pascal = raw
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join("");
  return `${P}${pascal || "Other"}`;
}

/** "HKWorkoutActivityTypeMixedCardio" / "Mixed Cardio" -> "Mixed cardio" (cardio notes for type "other"). */
export function prettyActivity(activity: string): string {
  const raw = hkActivityType(activity).slice(P.length).replace(/([a-z])([A-Z])/g, "$1 $2");
  return raw ? raw[0] + raw.slice(1).toLowerCase() : "Workout";
}

/** Same id the export importer writes, with the start normalised to UTC ISO. */
export const bridgeExternalId = (activity: string, startMs: number) => `health:${hkActivityType(activity)}|${new Date(startMs).toISOString()}`;

// ---------------------------------------------------------------- Dusk -> Shortcuts "Log Workout"

/** Shortcuts "Log Workout" type for a Dusk cardio type. */
export const SHORTCUT_CARDIO: Record<CardioEntry["type"], string> = {
  walk: "Walking",
  "incline walk": "Walking",
  run: "Running",
  bike: "Cycling",
  elliptical: "Elliptical",
  "stair master": "Stair Climbing",
  intervals: "High Intensity Interval Training",
  other: "Other",
};
export const SHORTCUT_STRENGTH = "Traditional Strength Training";

/**
 * MET values (Compendium of Physical Activities, typical gym intensity) used only when the
 * record has no measured calories. Active kcal = (MET - 1) x kg x hours, i.e. above resting,
 * which is what Health's "active energy" means. null = no honest estimate.
 */
export const MET: Record<CardioEntry["type"] | "strength", number | null> = {
  strength: 5,
  walk: 3.5,
  "incline walk": 6,
  run: 9.8,
  bike: 7,
  elliptical: 5,
  "stair master": 9,
  intervals: 8,
  other: null,
};

export function estimateActiveKcal(kind: CardioEntry["type"] | "strength", durationMin: number, bodyweightKg: number | null): number | null {
  const met = MET[kind];
  if (met == null || bodyweightKg == null || !(bodyweightKg > 0) || !(durationMin > 0)) return null;
  return Math.round((met - 1) * bodyweightKg * (durationMin / 60));
}
