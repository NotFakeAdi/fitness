/**
 * Domain types. Every synced record extends SyncedRecord.
 *
 * Conventions (all modules must follow):
 * - IDs are uuid v4 strings (crypto.randomUUID()).
 * - Timestamps are ISO-8601 UTC strings (new Date().toISOString()).
 * - "dateKey" is the calendar day in the user's configured timezone, "YYYY-MM-DD".
 * - Weights are stored in kg, lengths in cm, distance in km, energy in kcal,
 *   macros in grams. Convert only for display (see lib/units.ts).
 * - Unknown values are null, never 0. Never invent a value.
 * - Records are never hard-deleted by the UI: set deletedAt (soft delete) via repo.remove().
 */

export type ID = string;
export type ISODate = string; // UTC ISO timestamp
export type DateKey = string; // YYYY-MM-DD in the user's timezone

export interface SyncedRecord {
  id: ID;
  createdAt: ISODate;
  updatedAt: ISODate;
  deletedAt: ISODate | null;
  /** Local revision counter, +1 on every save. Used for conflict detection. */
  rev: number;
}

// ---------------------------------------------------------------- settings

export type WeightUnit = "kg" | "lb";
export type MassUnit = "g" | "oz";

export interface NutritionTargets {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
}

/** Saved inputs of the targets calculator (lib/nutrition/calculator.ts). */
export interface NutritionPlan {
  activity: "sedentary" | "light" | "moderate" | "very" | "athlete";
  /** g per kg bodyweight. */
  proteinPerKg: number;
  /** % of calories from fat. */
  fatPct: number;
  bodyFatPct: number | null;
  /** Bodyweight (kg) the current targets were calculated from. */
  basisWeightKg: number | null;
  /** Targets typed by hand; a recalculation keeps them. */
  manual: Partial<NutritionTargets>;
  /** Weight (kg) at which the "weight changed" prompt was dismissed. */
  dismissedWeightKg?: number | null;
}

export interface Settings extends SyncedRecord {
  /** Always "settings" — a singleton row. */
  id: "settings";
  profile: {
    name: string | null;
    birthDate: DateKey | null;
    sex: "male" | "female" | null;
    heightCm: number | null;
    /**
     * Uses a reliever inhaler: shows the inhaler line in the workout safety check.
     * Optional (added later). Missing = a settings row from before this field existed,
     * which reads as true (the original owner's setup). New installs write false.
     * Read through usesInhaler() in lib/settings-health.ts.
     */
    usesInhaler?: boolean;
  };
  weightUnit: WeightUnit;
  massUnit: MassUnit;
  timezone: string; // IANA, default Asia/Kolkata
  goals: {
    bodyweightKg: number | null;
    /** Target weekly rate of change in % bodyweight, negative for a cut. */
    weeklyRatePct: number | null;
    phase: "cut" | "maintain" | "gain" | null;
    /**
     * Calculator inputs behind nutritionTargets. Optional (added later; older rows lack it).
     * Kept inside `goals` so it syncs with the existing jsonb column, no migration.
     */
    plan?: NutritionPlan;
    /** The one-time "Set your targets" prompt was dismissed. Optional, same column. */
    targetsPromptDismissed?: boolean;
  };
  nutritionTargets: NutritionTargets;
  rest: { mainSec: number; compoundSec: number; isolationSec: number; autoStart: boolean; sound: boolean; vibrate: boolean };
  notifications: { restTimer: boolean; weighInReminder: boolean; inhalerReminder: boolean };
  appearance: { reducedMotion: "system" | "reduce" | "full" };
  measurementSites: string[];
  training: {
    showRirInput: boolean;
    showPrevious: boolean;
    // Optional (added later; older settings rows lack them). Read through lib/training/prefs.ts.
    // Kept inside `training` so they sync and back up with the existing column, no migration.
    /** Keep the screen awake during an active workout. Default true. */
    wakeLock?: boolean;
    /** Plate calculator bar. Default "standard" (20 kg / 45 lb). */
    barPreset?: "standard" | "womens" | "ez" | "custom";
    /** Custom bar weight in kg (used when barPreset is "custom"). */
    customBarKg?: number | null;
  };
  /**
   * The user's gym equipment, in kg. Optional (added later): missing = a settings row from before
   * the inventory was editable, which reads as the original owner's gym. Read through getGym() in
   * lib/gym.ts. Synced inside the `training` column (see sync/mappers.ts), so no migration.
   */
  gym?: GymInventory;
}

/** Equipment in the user's gym. Every weight in kg. */
export interface GymInventory {
  /** Olympic bar weight. */
  barKg: number;
  /** One of each plate size stocked (pairs assumed). */
  platesKg: number[];
  /** Dumbbells per hand that exist on the rack. */
  dumbbellsKg: number[];
  /** Smallest total barbell jump (normally 2 × the smallest plate). */
  smallestBarbellJumpKg: number;
  hasCables: boolean;
  cableNote?: string;
  hasSmith: boolean;
  /** Smith bar weight; null = unknown (log plates only). */
  smithBarKg: number | null;
  machinesNote?: string;
}

// ---------------------------------------------------------------- exercises

export type Muscle =
  | "chest" | "front delts" | "side delts" | "rear delts" | "triceps" | "biceps" | "forearms"
  | "lats" | "upper back" | "traps" | "lower back" | "abs" | "obliques"
  | "quads" | "hamstrings" | "glutes" | "adductors" | "abductors" | "calves";

export type Equipment =
  | "barbell" | "dumbbell" | "cable" | "machine" | "smith" | "bodyweight" | "assisted machine" | "other";

export type MovementPattern =
  | "horizontal push" | "vertical push" | "horizontal pull" | "vertical pull"
  | "squat" | "hinge" | "lunge" | "isolation" | "core" | "carry" | "cardio";

/** How load is entered for this exercise. */
export type LoadType =
  | "weight"      // normal external load in kg
  | "plates"      // Smith machine: log plate weight only, bar weight unknown
  | "assisted"    // assistance in kg: LESS is harder
  | "bodyweight"; // reps only (optional added load)

export interface Exercise extends SyncedRecord {
  name: string;
  aliases: string[];
  category: "compound" | "isolation";
  pattern: MovementPattern;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  equipment: Equipment;
  loadType: LoadType;
  /** free-exercise-db id (public domain, github.com/yuhonas/free-exercise-db) or null. */
  mediaId: string | null;
  /** Explains a media match that is a close but not exact form of this exercise. */
  mediaNote: string | null;
  setup: string[];
  instructions: string[];
  mistakes: string[];
  variations: string[];
  isCustom: boolean;
}

// ---------------------------------------------------------------- programme

export type ProgressionKind = "topset" | "double" | "assisted" | "none";

export interface ProgramExercise {
  id: ID;
  exerciseId: ID;
  role: "main" | "accessory";
  progression: ProgressionKind;
  /** Main lifts: top set range. Accessories: working-set range. */
  sets: number; // accessories: number of working sets; main lifts: 1 (the top set)
  repMin: number | null;
  repMax: number | null;
  /** Main lifts only. */
  backoffSets: number | null;
  backoffRepMin: number | null;
  backoffRepMax: number | null;
  /** Reps in reserve target. Main top set ~2, back-offs >=2. */
  targetRir: number | null;
  /** Prescribed starting load in kg (or plates kg / assistance kg). null = calibrate. */
  startWeight: number | null;
  backoffStartWeight: number | null;
  /** kg added when progressing; null = "next available load" (pins, dumbbells). */
  increment: number | null;
  restSec: number | null; // null -> default from settings by role/category
  perSide: boolean;
  notes: string;
}

export interface ProgramDay {
  id: ID;
  order: number; // 0-based position in the rotation
  name: string; // "Push 1"
  focus: string; // "Chest"
  kind: "lift" | "rest";
  exercises: ProgramExercise[];
  notes: string;
}

export interface Program extends SyncedRecord {
  name: string;
  startDate: DateKey;
  weeks: number;
  calibrationWeeks: number[]; // [1]
  deloadWeek: number; // 7
  active: boolean;
  days: ProgramDay[];
  rules: string[]; // plain-language rules shown in the app
  source: string; // where the programme came from
  /** Optional: working-weight changes made by accepting recommendations (newest last). */
  changelog?: ProgramChange[];
}

export interface ProgramChange {
  at: ISODate;
  programExerciseId: ID;
  exerciseId: ID;
  from: number | null;
  to: number | null;
  note: string;
  recommendationId: ID | null;
}

// ---------------------------------------------------------------- workouts

// ---------------------------------------------------------------- imports

export type ImportSource = "hevy" | "apple_health";

/** Session- or cardio-level data that native logging does not capture. All optional. */
export interface SessionMetrics {
  source?: ImportSource;
  /** App that recorded it, e.g. "Hevy", "Bevel", "Apple Watch" (Health sourceName). */
  sourceApp?: string;
  /** Stable id in the source, used to skip duplicates on re-import. */
  externalId?: string;
  /** Every source id merged into this record (e.g. a Health workout later filled from Hevy). Dedupe checks both. */
  externalIds?: string[];
  importedAt?: ISODate;
  description?: string;
  avgHr?: number;
  maxHr?: number;
  minHr?: number;
  activeKcal?: number;
  totalKcal?: number;
  distanceKm?: number;
  /** Heart-rate effort score 0-21 computed by Dusk from HR samples (not a vendor's strain). */
  effort?: number;
  /** Seconds spent in HR zones 1-5. */
  hrZonesSec?: number[];
  /** Raw source activity type, e.g. HKWorkoutActivityTypeTraditionalStrengthTraining. */
  activityType?: string;
}

/** Per-set data from imports. */
export interface SetMetrics {
  rpe?: number;
  durationSec?: number;
  /** This set was entered after the workout, so its completion marker is not a set timestamp. */
  addedFromHistory?: boolean;
  distanceKm?: number;
  /** Source set type verbatim, e.g. Hevy "dropset" / "failure". */
  sourceType?: string;
  supersetId?: string;
}

export type WorkoutStatus = "scheduled" | "in_progress" | "paused" | "interrupted" | "completed" | "abandoned";

export interface RestTimerState {
  setId: ID;
  startedAt: ISODate;
  durationSec: number;
}

export interface WorkoutSession extends SyncedRecord {
  programId: ID | null;
  programDayId: ID | null;
  programDayOrder: number | null;
  name: string;
  dateKey: DateKey;
  programWeek: number | null;
  isCalibration: boolean;
  isDeload: boolean;
  status: WorkoutStatus;
  startedAt: ISODate | null;
  endedAt: ISODate | null;
  /** Accumulated time actively in the app with the session running (not paused, not closed). */
  activeMs: number;
  /** Accumulated time explicitly paused. */
  pausedMs: number;
  /** Accumulated time the app was closed / backgrounded while in progress. */
  interruptedMs: number;
  /** Start of the current running segment (status in_progress) or pause (status paused). */
  segmentStartedAt: ISODate | null;
  /** Heartbeat written every few seconds while open; used to detect interruption. */
  lastSeenAt: ISODate | null;
  currentExerciseId: ID | null;
  restTimer: RestTimerState | null;
  notes: string;
  safetyAck: boolean; // inhaler + safeties checklist acknowledged
  stoppedForSafety: boolean;
  /** Extra data, mostly from imports (Hevy, Apple Health / Bevel). Null for native sessions. */
  metrics?: SessionMetrics | null;
}

export interface WorkoutExercise extends SyncedRecord {
  sessionId: ID;
  exerciseId: ID;
  programExerciseId: ID | null;
  order: number;
  role: "main" | "accessory";
  /** Snapshot of the prescription at the time the workout started. */
  prescription: ProgramExercise | null;
  notes: string;
  restSec: number;
}

export type SetKind = "warmup" | "top" | "backoff" | "working";

export interface WorkoutSet extends SyncedRecord {
  sessionId: ID;
  workoutExerciseId: ID;
  exerciseId: ID;
  order: number;
  kind: SetKind;
  targetWeight: number | null;
  targetRepMin: number | null;
  targetRepMax: number | null;
  targetRir: number | null;
  /** Entered values (may be filled before completion = unfinished input, still persisted). */
  weight: number | null;
  reps: number | null;
  rir: number | null;
  completedAt: ISODate | null;
  isPr: boolean;
  /** Extra per-set data from imports (RPE, timed/distance sets, source set type). */
  metrics?: SetMetrics | null;
}

/** A recommendation from the progression engine, waiting for the user to accept or dismiss. */
export interface Recommendation extends SyncedRecord {
  programId: ID;
  programExerciseId: ID;
  exerciseId: ID;
  kind: "increase" | "hold" | "reduce" | "deload" | "info";
  fromWeight: number | null;
  toWeight: number | null;
  reason: string;
  basedOnSessionIds: ID[];
  status: "pending" | "accepted" | "dismissed";
  decidedAt: ISODate | null;
}

// ---------------------------------------------------------------- food

export type NutrientSource = "manual" | "label" | "imported";
export type FoodUnit = "piece" | "g" | "ml" | "scoop" | "slice" | "serving" | "cup" | "tbsp" | "tsp" | "oz";

export interface Nutrients {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  /** Optional extras, e.g. { sodium_mg: 120, sugar_g: 3 }. Keys include the unit. */
  micros: Record<string, number>;
}

export interface Food extends SyncedRecord {
  name: string;
  brand: string | null;
  /** Nutrients are per (servingQty servingUnit), e.g. per 1 piece, per 100 g. */
  servingQty: number;
  servingUnit: FoodUnit;
  /** Optional gram weight of one servingQty, allows logging in grams too. */
  servingGrams: number | null;
  nutrients: Nutrients;
  source: NutrientSource;
  sourceNote: string | null;
  favorite: boolean;
  archived: boolean;
  lastUsedAt: ISODate | null;
}

export interface FoodSnapshot {
  name: string;
  brand: string | null;
  servingQty: number;
  servingUnit: FoodUnit;
  servingGrams: number | null;
  nutrients: Nutrients;
  source: NutrientSource;
}

export interface FoodEntry extends SyncedRecord {
  dateKey: DateKey;
  loggedAt: ISODate;
  foodId: ID | null; // null for quick add
  mealId: ID | null; // set when logged as part of a saved meal
  group: string | null; // optional free label, no forced breakfast/lunch/dinner
  quantity: number;
  unit: FoodUnit;
  /** Frozen copy of the food at log time. Totals are always computed from this. */
  snapshot: FoodSnapshot;
  /** Idempotency key from the UI action; the same key is never logged twice. */
  clientOpId: string;
}

export interface SavedMeal extends SyncedRecord {
  name: string;
  items: { foodId: ID; quantity: number; unit: FoodUnit }[];
  favorite: boolean;
  lastUsedAt: ISODate | null;
}

// ---------------------------------------------------------------- body & recovery

export interface BodyweightEntry extends SyncedRecord {
  dateKey: DateKey;
  measuredAt: ISODate;
  weightKg: number;
  note: string;
}

export interface MeasurementEntry extends SyncedRecord {
  dateKey: DateKey;
  measuredAt: ISODate;
  site: string; // "waist", "chest", ...
  valueCm: number;
  note: string;
}

/** Progress photos stay on this device only (blobs are not synced). */
export interface ProgressPhoto extends SyncedRecord {
  dateKey: DateKey;
  pose: string;
  blob: Blob;
  mime: string;
  note: string;
}

export interface CardioEntry extends SyncedRecord {
  dateKey: DateKey;
  startedAt: ISODate | null;
  sessionId: ID | null; // attached to a lifting session if done after it
  type: "incline walk" | "elliptical" | "stair master" | "walk" | "bike" | "run" | "intervals" | "other";
  durationMin: number;
  distanceKm: number | null;
  inclinePct: number | null;
  resistance: number | null;
  speedKmh: number | null;
  avgHr: number | null;
  /** Extra data from imports (source app, max HR, calories, effort). */
  metrics?: SessionMetrics | null;
  notes: string;
}

/** Daily Apple Health summary pushed by the iOS Shortcut bridge. One row per day (id = "hd-" + dateKey). */
export interface HealthDaily extends SyncedRecord {
  dateKey: DateKey;
  steps: number | null;
  activeKcal: number | null;
  walkingKm: number | null;
  flights: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  vo2max: number | null;
  bodyFatPct: number | null;
  sleepMin: number | null;
  source: string;
}

export interface CheckIn extends SyncedRecord {
  dateKey: DateKey;
  sleepHours: number | null;
  sleepQuality: number | null; // 1-5
  energy: number | null; // 1-5
  soreness: number | null; // 1-5 (5 = very sore)
  readiness: number | null; // 1-5
  notes: string;
}

// ---------------------------------------------------------------- sync

export type TableName =
  | "settings" | "exercises" | "programs" | "sessions" | "sessionExercises" | "sets" | "recommendations"
  | "foods" | "foodEntries" | "meals" | "bodyweights" | "measurements" | "photos" | "cardio" | "checkins" | "healthDaily";

export interface OutboxOp {
  opId: string;
  table: TableName;
  recordId: ID;
  op: "upsert";
  /** rev of the record when queued; the latest op per record wins. */
  rev: number;
  queuedAt: ISODate;
  attempts: number;
  lastError: string | null;
  /**
   * Account that owns this pending change: a Supabase user id, or "local" for
   * changes made while signed out. Absent = the device's current owner
   * (meta "sync:owner"); the sync runtime stamps it whenever the owner
   * changes. See lib/sync/account.ts and docs/SYNC.md.
   */
  owner?: string;
}

export interface MetaRow {
  key: string;
  value: unknown;
}
