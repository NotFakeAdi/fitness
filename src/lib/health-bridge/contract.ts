/**
 * Apple Health bridge contract (iOS Shortcuts <-> Dusk API).
 * A web app cannot reach HealthKit, so two user-built Shortcuts move data:
 *  - "Dusk → Health": GET /api/health/pull, logs each item with Log Workout / Log Health Sample,
 *    then POST /api/health/ack { cursor } so the same items are not sent again.
 *  - "Health → Dusk": Find Health Samples, then POST /api/health/push with HealthPushPayload.
 * Auth: `Authorization: Bearer <token>` — a personal token created in Settings → Apple Health
 * (only its hash is stored). Units are fixed so Shortcuts need no conversion.
 */

/** One item to write into Apple Health. Times are ISO 8601 with offset. */
export type HealthPullItem =
  | {
      kind: "workout";
      id: string;
      /** Shortcuts "Log Workout" activity name, e.g. "Traditional Strength Training", "Walking", "Running", "Cycling", "Elliptical", "Stair Climbing", "High Intensity Interval Training", "Other". */
      activity: string;
      start: string;
      end: string;
      durationMin: number;
      kcal: number | null;
      distanceKm: number | null;
      name: string;
    }
  | { kind: "bodyweight"; id: string; date: string; kg: number }
  | {
      /** One per logged meal slot per day (aggregated food entries). */
      kind: "nutrition";
      id: string;
      date: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fiberG: number | null;
      label: string;
    };

export interface HealthPullResponse {
  items: HealthPullItem[];
  /** Same items split by kind for simpler Shortcut loops. */
  workouts: Extract<HealthPullItem, { kind: "workout" }>[];
  bodyweights: Extract<HealthPullItem, { kind: "bodyweight" }>[];
  nutrition: Extract<HealthPullItem, { kind: "nutrition" }>[];
  /** Pass back to /api/health/ack after logging succeeded. */
  cursor: string;
  count: number;
}

/**
 * What the "Health → Dusk" Shortcut sends. Every field optional. Values may arrive as
 * numbers or Shortcut text like "8,234" or "72.4 kg"; dates as ISO or Shortcut date text.
 */
export interface HealthPushPayload {
  /** Days the user's phone is in, e.g. "Asia/Kolkata". */
  timeZone?: string;
  /** Daily totals: one entry per day. */
  steps?: { date: string; value: number | string }[];
  activeKcal?: { date: string; value: number | string }[];
  walkingKm?: { date: string; value: number | string }[];
  flights?: { date: string; value: number | string }[];
  /** Point samples. */
  restingHr?: { date: string; value: number | string }[];
  hrvMs?: { date: string; value: number | string }[];
  vo2max?: { date: string; value: number | string }[];
  weightKg?: { date: string; value: number | string }[];
  bodyFatPct?: { date: string; value: number | string }[];
  /** Sleep segments (asleep only), summed per night (night = date the sleep ends). */
  sleep?: { start: string; end: string; stage?: string }[];
  /** Workouts recorded by other apps (Watch, Bevel...). */
  workouts?: { activity: string; start: string; end: string; kcal?: number | string; distanceKm?: number | string; avgHr?: number | string; source?: string }[];
}

export interface HealthPushResult {
  ok: true;
  days: number;
  bodyweights: number;
  workouts: number;
  skipped: number;
}
