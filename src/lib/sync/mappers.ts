/**
 * camelCase local records <-> snake_case Postgres rows. One explicit, typed
 * mapper per table; keep in step with supabase/migrations.
 *
 * toRow never emits user_id / server_updated_at (the adapter and the database
 * own those). device_id is added by the push step.
 */
import type {
  BodyweightEntry, CardioEntry, CheckIn, Exercise, Food, FoodEntry, FoodSnapshot, HealthDaily, FoodUnit, MeasurementEntry,
  Nutrients, Program, ProgramDay, ProgramExercise, Recommendation, RestTimerState, SavedMeal, SessionMetrics, Settings,
  SetMetrics, SyncedRecord, WorkoutExercise, WorkoutSession, WorkoutSet,
} from "../types";
import type { SyncRecordMap, SyncTable } from "./tables";

// ---------------------------------------------------------------- shared

export interface BaseRow {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  rev: number;
  /** Present on rows read from the server. */
  device_id?: string | null;
  user_id?: string;
  server_updated_at?: string;
}

export interface Mapper<R extends SyncedRecord, Row extends BaseRow> {
  toRow(r: R): Row;
  fromRow(row: Row): R;
}

/** Postgres returns "2026-01-01T10:00:00.123+00:00"; locally we keep "...Z". */
export const isoTs = (v: string): string => new Date(v).toISOString();
export const isoTsOrNull = (v: string | null | undefined): string | null => (v === null || v === undefined ? null : isoTs(v));
const orNull = <T>(v: T | null | undefined): T | null => (v === undefined ? null : v);
const arr = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? [...v] : []);
const str = (v: string | null | undefined): string => v ?? "";
const bool = (v: boolean | null | undefined): boolean => v === true;
/**
 * Optional jsonb `metrics` column (migration 0006). Only emitted when it has a
 * value, so projects that have not run 0006 yet still accept native records.
 */
const metricsCol = <M extends object>(v: M | null | undefined): { metrics?: M } => (v ? { metrics: { ...v } } : {});
/** "YYYY-MM-DD" from a date column (or an already-plain key). */
const dateKey = (v: string): string => (v.length > 10 ? v.slice(0, 10) : v);

function baseToRow(r: SyncedRecord): BaseRow {
  return {
    id: r.id,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: orNull(r.deletedAt),
    rev: r.rev,
  };
}

function baseFromRow(row: BaseRow): SyncedRecord {
  return {
    id: row.id,
    createdAt: isoTs(row.created_at),
    updatedAt: isoTs(row.updated_at),
    deletedAt: isoTsOrNull(row.deleted_at),
    rev: Number(row.rev),
  };
}

// ---------------------------------------------------------------- settings

export interface SettingsRow extends BaseRow {
  profile: Settings["profile"];
  weight_unit: Settings["weightUnit"];
  mass_unit: Settings["massUnit"];
  timezone: string;
  goals: Settings["goals"];
  nutrition_targets: Settings["nutritionTargets"];
  rest: Settings["rest"];
  notifications: Settings["notifications"];
  appearance: Settings["appearance"];
  measurement_sites: string[];
  /** Also carries the gym inventory as `training.gym` (see settingsMapper). */
  training: Settings["training"] & { gym?: Settings["gym"] };
}

type PackedTraining = Settings["training"] & { gym?: Settings["gym"] };

function unpackTraining(t: PackedTraining | null | undefined): Pick<Settings, "training" | "gym"> {
  if (!t || typeof t !== "object" || !("gym" in t)) return { training: t as Settings["training"] };
  const { gym, ...training } = t;
  return gym ? { training, gym } : { training };
}

export const settingsMapper: Mapper<Settings, SettingsRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    profile: r.profile,
    weight_unit: r.weightUnit,
    mass_unit: r.massUnit,
    timezone: r.timezone,
    goals: r.goals,
    nutrition_targets: r.nutritionTargets,
    rest: r.rest,
    notifications: r.notifications,
    appearance: r.appearance,
    measurement_sites: arr(r.measurementSites),
    // The gym inventory rides inside the training jsonb column: no schema migration needed.
    training: r.gym ? { ...r.training, gym: r.gym } : r.training,
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    id: "settings",
    profile: row.profile,
    weightUnit: row.weight_unit,
    massUnit: row.mass_unit,
    timezone: row.timezone,
    goals: row.goals,
    nutritionTargets: row.nutrition_targets,
    rest: row.rest,
    notifications: row.notifications,
    appearance: row.appearance,
    measurementSites: arr(row.measurement_sites),
    ...unpackTraining(row.training),
  }),
};

// ---------------------------------------------------------------- exercises

export interface ExerciseRow extends BaseRow {
  name: string;
  aliases: string[];
  category: Exercise["category"];
  pattern: Exercise["pattern"];
  primary_muscles: Exercise["primaryMuscles"];
  secondary_muscles: Exercise["secondaryMuscles"];
  equipment: Exercise["equipment"];
  load_type: Exercise["loadType"];
  media_id: string | null;
  media_note: string | null;
  setup: string[];
  instructions: string[];
  mistakes: string[];
  variations: string[];
  is_custom: boolean;
}

export const exerciseMapper: Mapper<Exercise, ExerciseRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    name: r.name,
    aliases: arr(r.aliases),
    category: r.category,
    pattern: r.pattern,
    primary_muscles: arr(r.primaryMuscles),
    secondary_muscles: arr(r.secondaryMuscles),
    equipment: r.equipment,
    load_type: r.loadType,
    media_id: orNull(r.mediaId),
    media_note: orNull(r.mediaNote),
    setup: arr(r.setup),
    instructions: arr(r.instructions),
    mistakes: arr(r.mistakes),
    variations: arr(r.variations),
    is_custom: bool(r.isCustom),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    name: row.name,
    aliases: arr(row.aliases),
    category: row.category,
    pattern: row.pattern,
    primaryMuscles: arr(row.primary_muscles),
    secondaryMuscles: arr(row.secondary_muscles),
    equipment: row.equipment,
    loadType: row.load_type,
    mediaId: orNull(row.media_id),
    mediaNote: orNull(row.media_note),
    setup: arr(row.setup),
    instructions: arr(row.instructions),
    mistakes: arr(row.mistakes),
    variations: arr(row.variations),
    isCustom: bool(row.is_custom),
  }),
};

// ---------------------------------------------------------------- programmes

export interface ProgramRow extends BaseRow {
  name: string;
  start_date: string;
  weeks: number;
  calibration_weeks: number[];
  deload_week: number;
  active: boolean;
  days: ProgramDay[];
  rules: string[];
  source: string;
}

export const programMapper: Mapper<Program, ProgramRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    name: r.name,
    start_date: r.startDate,
    weeks: r.weeks,
    calibration_weeks: arr(r.calibrationWeeks),
    deload_week: r.deloadWeek,
    active: bool(r.active),
    days: arr(r.days),
    rules: arr(r.rules),
    source: str(r.source),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    name: row.name,
    startDate: dateKey(row.start_date),
    weeks: row.weeks,
    calibrationWeeks: arr(row.calibration_weeks),
    deloadWeek: row.deload_week,
    active: bool(row.active),
    days: arr(row.days),
    rules: arr(row.rules),
    source: str(row.source),
  }),
};

// ---------------------------------------------------------------- workouts

export interface SessionRow extends BaseRow {
  program_id: string | null;
  program_day_id: string | null;
  program_day_order: number | null;
  name: string;
  date_key: string;
  program_week: number | null;
  is_calibration: boolean;
  is_deload: boolean;
  status: WorkoutSession["status"];
  started_at: string | null;
  ended_at: string | null;
  active_ms: number;
  paused_ms: number;
  interrupted_ms: number;
  segment_started_at: string | null;
  last_seen_at: string | null;
  current_exercise_id: string | null;
  rest_timer: RestTimerState | null;
  notes: string;
  safety_ack: boolean;
  stopped_for_safety: boolean;
  /** Migration 0006; absent on rows from projects that have not run it. */
  metrics?: SessionMetrics | null;
}

export const sessionMapper: Mapper<WorkoutSession, SessionRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    program_id: orNull(r.programId),
    program_day_id: orNull(r.programDayId),
    program_day_order: orNull(r.programDayOrder),
    name: r.name,
    date_key: r.dateKey,
    program_week: orNull(r.programWeek),
    is_calibration: bool(r.isCalibration),
    is_deload: bool(r.isDeload),
    status: r.status,
    started_at: orNull(r.startedAt),
    ended_at: orNull(r.endedAt),
    active_ms: Math.round(r.activeMs ?? 0),
    paused_ms: Math.round(r.pausedMs ?? 0),
    interrupted_ms: Math.round(r.interruptedMs ?? 0),
    segment_started_at: orNull(r.segmentStartedAt),
    last_seen_at: orNull(r.lastSeenAt),
    current_exercise_id: orNull(r.currentExerciseId),
    rest_timer: orNull(r.restTimer),
    notes: str(r.notes),
    safety_ack: bool(r.safetyAck),
    stopped_for_safety: bool(r.stoppedForSafety),
    ...metricsCol(r.metrics),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    programId: orNull(row.program_id),
    programDayId: orNull(row.program_day_id),
    programDayOrder: orNull(row.program_day_order),
    name: row.name,
    dateKey: dateKey(row.date_key),
    programWeek: orNull(row.program_week),
    isCalibration: bool(row.is_calibration),
    isDeload: bool(row.is_deload),
    status: row.status,
    startedAt: isoTsOrNull(row.started_at),
    endedAt: isoTsOrNull(row.ended_at),
    activeMs: Number(row.active_ms ?? 0),
    pausedMs: Number(row.paused_ms ?? 0),
    interruptedMs: Number(row.interrupted_ms ?? 0),
    segmentStartedAt: isoTsOrNull(row.segment_started_at),
    lastSeenAt: isoTsOrNull(row.last_seen_at),
    currentExerciseId: orNull(row.current_exercise_id),
    restTimer: orNull(row.rest_timer),
    notes: str(row.notes),
    safetyAck: bool(row.safety_ack),
    stoppedForSafety: bool(row.stopped_for_safety),
    metrics: row.metrics ?? null,
  }),
};

export interface SessionExerciseRow extends BaseRow {
  session_id: string;
  exercise_id: string;
  program_exercise_id: string | null;
  sort_order: number;
  role: WorkoutExercise["role"];
  prescription: ProgramExercise | null;
  notes: string;
  rest_sec: number;
}

export const sessionExerciseMapper: Mapper<WorkoutExercise, SessionExerciseRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    session_id: r.sessionId,
    exercise_id: r.exerciseId,
    program_exercise_id: orNull(r.programExerciseId),
    sort_order: r.order,
    role: r.role,
    prescription: orNull(r.prescription),
    notes: str(r.notes),
    rest_sec: r.restSec,
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    sessionId: row.session_id,
    exerciseId: row.exercise_id,
    programExerciseId: orNull(row.program_exercise_id),
    order: row.sort_order,
    role: row.role,
    prescription: orNull(row.prescription),
    notes: str(row.notes),
    restSec: row.rest_sec,
  }),
};

export interface SetRow extends BaseRow {
  session_id: string;
  workout_exercise_id: string;
  exercise_id: string;
  sort_order: number;
  kind: WorkoutSet["kind"];
  target_weight: number | null;
  target_rep_min: number | null;
  target_rep_max: number | null;
  target_rir: number | null;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  completed_at: string | null;
  is_pr: boolean;
  /** Migration 0006; absent on rows from projects that have not run it. */
  metrics?: SetMetrics | null;
}

export const setMapper: Mapper<WorkoutSet, SetRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    session_id: r.sessionId,
    workout_exercise_id: r.workoutExerciseId,
    exercise_id: r.exerciseId,
    sort_order: r.order,
    kind: r.kind,
    target_weight: orNull(r.targetWeight),
    target_rep_min: orNull(r.targetRepMin),
    target_rep_max: orNull(r.targetRepMax),
    target_rir: orNull(r.targetRir),
    weight: orNull(r.weight),
    reps: orNull(r.reps),
    rir: orNull(r.rir),
    completed_at: orNull(r.completedAt),
    is_pr: bool(r.isPr),
    ...metricsCol(r.metrics),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    sessionId: row.session_id,
    workoutExerciseId: row.workout_exercise_id,
    exerciseId: row.exercise_id,
    order: row.sort_order,
    kind: row.kind,
    targetWeight: orNull(row.target_weight),
    targetRepMin: orNull(row.target_rep_min),
    targetRepMax: orNull(row.target_rep_max),
    targetRir: orNull(row.target_rir),
    weight: orNull(row.weight),
    reps: orNull(row.reps),
    rir: orNull(row.rir),
    completedAt: isoTsOrNull(row.completed_at),
    isPr: bool(row.is_pr),
    metrics: row.metrics ?? null,
  }),
};

export interface RecommendationRow extends BaseRow {
  program_id: string;
  program_exercise_id: string;
  exercise_id: string;
  kind: Recommendation["kind"];
  from_weight: number | null;
  to_weight: number | null;
  reason: string;
  based_on_session_ids: string[];
  status: Recommendation["status"];
  decided_at: string | null;
}

export const recommendationMapper: Mapper<Recommendation, RecommendationRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    program_id: r.programId,
    program_exercise_id: r.programExerciseId,
    exercise_id: r.exerciseId,
    kind: r.kind,
    from_weight: orNull(r.fromWeight),
    to_weight: orNull(r.toWeight),
    reason: str(r.reason),
    based_on_session_ids: arr(r.basedOnSessionIds),
    status: r.status,
    decided_at: orNull(r.decidedAt),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    programId: row.program_id,
    programExerciseId: row.program_exercise_id,
    exerciseId: row.exercise_id,
    kind: row.kind,
    fromWeight: orNull(row.from_weight),
    toWeight: orNull(row.to_weight),
    reason: str(row.reason),
    basedOnSessionIds: arr(row.based_on_session_ids),
    status: row.status,
    decidedAt: isoTsOrNull(row.decided_at),
  }),
};

// ---------------------------------------------------------------- food

export interface FoodRow extends BaseRow {
  name: string;
  brand: string | null;
  serving_qty: number;
  serving_unit: FoodUnit;
  serving_grams: number | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  micros: Record<string, number>;
  source: Food["source"];
  source_note: string | null;
  favorite: boolean;
  archived: boolean;
  last_used_at: string | null;
}

export const foodMapper: Mapper<Food, FoodRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    name: r.name,
    brand: orNull(r.brand),
    serving_qty: r.servingQty,
    serving_unit: r.servingUnit,
    serving_grams: orNull(r.servingGrams),
    calories: orNull(r.nutrients?.calories),
    protein: orNull(r.nutrients?.protein),
    carbs: orNull(r.nutrients?.carbs),
    fat: orNull(r.nutrients?.fat),
    fiber: orNull(r.nutrients?.fiber),
    micros: { ...(r.nutrients?.micros ?? {}) },
    source: r.source,
    source_note: orNull(r.sourceNote),
    favorite: bool(r.favorite),
    archived: bool(r.archived),
    last_used_at: orNull(r.lastUsedAt),
  }),
  fromRow: (row) => {
    const nutrients: Nutrients = {
      calories: orNull(row.calories),
      protein: orNull(row.protein),
      carbs: orNull(row.carbs),
      fat: orNull(row.fat),
      fiber: orNull(row.fiber),
      micros: { ...(row.micros ?? {}) },
    };
    return {
      ...baseFromRow(row),
      name: row.name,
      brand: orNull(row.brand),
      servingQty: row.serving_qty,
      servingUnit: row.serving_unit,
      servingGrams: orNull(row.serving_grams),
      nutrients,
      source: row.source,
      sourceNote: orNull(row.source_note),
      favorite: bool(row.favorite),
      archived: bool(row.archived),
      lastUsedAt: isoTsOrNull(row.last_used_at),
    };
  },
};

export interface MealRow extends BaseRow {
  name: string;
  items: SavedMeal["items"];
  favorite: boolean;
  last_used_at: string | null;
}

export const mealMapper: Mapper<SavedMeal, MealRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    name: r.name,
    items: arr(r.items),
    favorite: bool(r.favorite),
    last_used_at: orNull(r.lastUsedAt),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    name: row.name,
    items: arr(row.items),
    favorite: bool(row.favorite),
    lastUsedAt: isoTsOrNull(row.last_used_at),
  }),
};

export interface FoodEntryRow extends BaseRow {
  date_key: string;
  logged_at: string;
  food_id: string | null;
  meal_id: string | null;
  group_label: string | null;
  quantity: number;
  unit: FoodUnit;
  snapshot: FoodSnapshot;
  client_op_id: string;
}

export const foodEntryMapper: Mapper<FoodEntry, FoodEntryRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    logged_at: r.loggedAt,
    food_id: orNull(r.foodId),
    meal_id: orNull(r.mealId),
    group_label: orNull(r.group),
    quantity: r.quantity,
    unit: r.unit,
    snapshot: r.snapshot,
    client_op_id: r.clientOpId,
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    loggedAt: isoTs(row.logged_at),
    foodId: orNull(row.food_id),
    mealId: orNull(row.meal_id),
    group: orNull(row.group_label),
    quantity: row.quantity,
    unit: row.unit,
    snapshot: row.snapshot,
    clientOpId: row.client_op_id,
  }),
};

// ---------------------------------------------------------------- body & recovery

export interface BodyweightRow extends BaseRow {
  date_key: string;
  measured_at: string;
  weight_kg: number;
  note: string;
}

export const bodyweightMapper: Mapper<BodyweightEntry, BodyweightRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    measured_at: r.measuredAt,
    weight_kg: r.weightKg,
    note: str(r.note),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    measuredAt: isoTs(row.measured_at),
    weightKg: row.weight_kg,
    note: str(row.note),
  }),
};

export interface MeasurementRow extends BaseRow {
  date_key: string;
  measured_at: string;
  site: string;
  value_cm: number;
  note: string;
}

export const measurementMapper: Mapper<MeasurementEntry, MeasurementRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    measured_at: r.measuredAt,
    site: r.site,
    value_cm: r.valueCm,
    note: str(r.note),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    measuredAt: isoTs(row.measured_at),
    site: row.site,
    valueCm: row.value_cm,
    note: str(row.note),
  }),
};

export interface CardioRow extends BaseRow {
  date_key: string;
  started_at: string | null;
  session_id: string | null;
  type: CardioEntry["type"];
  duration_min: number;
  distance_km: number | null;
  incline_pct: number | null;
  resistance: number | null;
  speed_kmh: number | null;
  avg_hr: number | null;
  notes: string;
  /** Migration 0006; absent on rows from projects that have not run it. */
  metrics?: SessionMetrics | null;
}

export const cardioMapper: Mapper<CardioEntry, CardioRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    started_at: orNull(r.startedAt),
    session_id: orNull(r.sessionId),
    type: r.type,
    duration_min: r.durationMin,
    distance_km: orNull(r.distanceKm),
    incline_pct: orNull(r.inclinePct),
    resistance: orNull(r.resistance),
    speed_kmh: orNull(r.speedKmh),
    avg_hr: orNull(r.avgHr),
    notes: str(r.notes),
    ...metricsCol(r.metrics),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    startedAt: isoTsOrNull(row.started_at),
    sessionId: orNull(row.session_id),
    type: row.type,
    durationMin: row.duration_min,
    distanceKm: orNull(row.distance_km),
    inclinePct: orNull(row.incline_pct),
    resistance: orNull(row.resistance),
    speedKmh: orNull(row.speed_kmh),
    avgHr: orNull(row.avg_hr),
    notes: str(row.notes),
    metrics: row.metrics ?? null,
  }),
};

export interface CheckInRow extends BaseRow {
  date_key: string;
  sleep_hours: number | null;
  sleep_quality: number | null;
  energy: number | null;
  soreness: number | null;
  readiness: number | null;
  notes: string;
}

export const checkInMapper: Mapper<CheckIn, CheckInRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    sleep_hours: orNull(r.sleepHours),
    sleep_quality: orNull(r.sleepQuality),
    energy: orNull(r.energy),
    soreness: orNull(r.soreness),
    readiness: orNull(r.readiness),
    notes: str(r.notes),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    sleepHours: orNull(row.sleep_hours),
    sleepQuality: orNull(row.sleep_quality),
    energy: orNull(row.energy),
    soreness: orNull(row.soreness),
    readiness: orNull(row.readiness),
    notes: str(row.notes),
  }),
};

// ---------------------------------------------------------------- health daily

/** One row per day from the Apple Health bridge (migration 0007). Numerics may arrive as strings. */
export interface HealthDailyRow extends BaseRow {
  date_key: string;
  steps: number | null;
  active_kcal: number | null;
  walking_km: number | null;
  flights: number | null;
  resting_hr: number | null;
  hrv_ms: number | null;
  vo2max: number | null;
  body_fat_pct: number | null;
  sleep_min: number | null;
  source: string;
}

/** Postgres numeric columns come back as strings through PostgREST. */
const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export const healthDailyMapper: Mapper<HealthDaily, HealthDailyRow> = {
  toRow: (r) => ({
    ...baseToRow(r),
    date_key: r.dateKey,
    steps: orNull(r.steps),
    active_kcal: orNull(r.activeKcal),
    walking_km: orNull(r.walkingKm),
    flights: orNull(r.flights),
    resting_hr: orNull(r.restingHr),
    hrv_ms: orNull(r.hrvMs),
    vo2max: orNull(r.vo2max),
    body_fat_pct: orNull(r.bodyFatPct),
    sleep_min: orNull(r.sleepMin),
    source: str(r.source),
  }),
  fromRow: (row) => ({
    ...baseFromRow(row),
    dateKey: dateKey(row.date_key),
    steps: num(row.steps),
    activeKcal: num(row.active_kcal),
    walkingKm: num(row.walking_km),
    flights: num(row.flights),
    restingHr: num(row.resting_hr),
    hrvMs: num(row.hrv_ms),
    vo2max: num(row.vo2max),
    bodyFatPct: num(row.body_fat_pct),
    sleepMin: num(row.sleep_min),
    source: str(row.source),
  }),
};

// ---------------------------------------------------------------- registry

export type RowMap = {
  settings: SettingsRow;
  exercises: ExerciseRow;
  programs: ProgramRow;
  sessions: SessionRow;
  sessionExercises: SessionExerciseRow;
  sets: SetRow;
  recommendations: RecommendationRow;
  foods: FoodRow;
  meals: MealRow;
  foodEntries: FoodEntryRow;
  bodyweights: BodyweightRow;
  measurements: MeasurementRow;
  cardio: CardioRow;
  checkins: CheckInRow;
  healthDaily: HealthDailyRow;
};

export const MAPPERS: { [T in SyncTable]: Mapper<SyncRecordMap[T], RowMap[T]> } = {
  settings: settingsMapper,
  exercises: exerciseMapper,
  programs: programMapper,
  sessions: sessionMapper,
  sessionExercises: sessionExerciseMapper,
  sets: setMapper,
  recommendations: recommendationMapper,
  foods: foodMapper,
  meals: mealMapper,
  foodEntries: foodEntryMapper,
  bodyweights: bodyweightMapper,
  measurements: measurementMapper,
  cardio: cardioMapper,
  checkins: checkInMapper,
  healthDaily: healthDailyMapper,
};

/** Untyped access for generic engine code. */
export function toRow(table: SyncTable, rec: SyncedRecord): BaseRow {
  return (MAPPERS[table] as unknown as Mapper<SyncedRecord, BaseRow>).toRow(rec);
}
export function fromRow(table: SyncTable, row: BaseRow): SyncedRecord {
  return (MAPPERS[table] as unknown as Mapper<SyncedRecord, BaseRow>).fromRow(row);
}

// ---------------------------------------------------------------- comparison

/** JSON with sorted keys; undefined members dropped. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map((x) => stableStringify(x)).join(",")}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}

const META_COLS = new Set(["created_at", "updated_at", "rev", "device_id", "user_id", "server_updated_at"]);

/**
 * True when two versions of a record hold the same user data (ignoring
 * createdAt / updatedAt / rev). Both sides go through the mapper so missing
 * vs null fields and timestamp formats do not count as differences.
 */
export function sameContent(table: SyncTable, a: SyncedRecord, b: SyncedRecord): boolean {
  const strip = (r: SyncedRecord) => {
    const row = toRow(table, r) as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) if (!META_COLS.has(k)) out[k] = v;
    if (typeof out.deleted_at === "string") out.deleted_at = isoTs(out.deleted_at);
    return stableStringify(out);
  };
  return strip(a) === strip(b);
}
