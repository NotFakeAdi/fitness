import Dexie, { type EntityTable } from "dexie";
import type {
  BodyweightEntry, CardioEntry, CheckIn, Exercise, Food, HealthDaily, FoodEntry, MeasurementEntry, MetaRow,
  OutboxOp, Program, ProgressPhoto, Recommendation, SavedMeal, Settings, WorkoutExercise,
  WorkoutSession, WorkoutSet,
} from "./types";

/**
 * Local-first store. IndexedDB is the source of truth on this device; the sync
 * engine (lib/sync) pushes the outbox to Supabase when configured.
 *
 * Never write to these tables directly from UI code: use lib/repo.ts so every
 * change is stamped (updatedAt, rev) and queued in the outbox atomically.
 */
export class FitnessDB extends Dexie {
  settings!: EntityTable<Settings, "id">;
  exercises!: EntityTable<Exercise, "id">;
  programs!: EntityTable<Program, "id">;
  sessions!: EntityTable<WorkoutSession, "id">;
  sessionExercises!: EntityTable<WorkoutExercise, "id">;
  sets!: EntityTable<WorkoutSet, "id">;
  recommendations!: EntityTable<Recommendation, "id">;
  foods!: EntityTable<Food, "id">;
  foodEntries!: EntityTable<FoodEntry, "id">;
  meals!: EntityTable<SavedMeal, "id">;
  bodyweights!: EntityTable<BodyweightEntry, "id">;
  measurements!: EntityTable<MeasurementEntry, "id">;
  photos!: EntityTable<ProgressPhoto, "id">;
  cardio!: EntityTable<CardioEntry, "id">;
  checkins!: EntityTable<CheckIn, "id">;
  healthDaily!: EntityTable<HealthDaily, "id">;
  outbox!: EntityTable<OutboxOp, "opId">;
  meta!: EntityTable<MetaRow, "key">;

  constructor(name = "fitness-os") {
    super(name);
    this.version(1).stores({
      settings: "id",
      exercises: "id, name, equipment, category, pattern, isCustom, updatedAt",
      programs: "id, active, updatedAt",
      sessions: "id, dateKey, status, programDayId, startedAt, updatedAt",
      sessionExercises: "id, sessionId, exerciseId, updatedAt",
      sets: "id, sessionId, workoutExerciseId, exerciseId, completedAt, updatedAt",
      recommendations: "id, programExerciseId, status, updatedAt",
      foods: "id, name, favorite, lastUsedAt, archived, updatedAt",
      foodEntries: "id, dateKey, foodId, mealId, &clientOpId, loggedAt, updatedAt",
      meals: "id, name, lastUsedAt, updatedAt",
      bodyweights: "id, dateKey, measuredAt, updatedAt",
      measurements: "id, dateKey, site, updatedAt",
      photos: "id, dateKey, updatedAt",
      cardio: "id, dateKey, sessionId, updatedAt",
      checkins: "id, dateKey, updatedAt",
      outbox: "opId, table, recordId, queuedAt",
      meta: "key",
    });
    // v2: daily Apple Health summaries (Shortcuts bridge). Additive, no upgrade step needed.
    this.version(2).stores({
      healthDaily: "id, dateKey, updatedAt",
    });
  }
}

let _db: FitnessDB | null = null;

/** The app database. Only call in the browser (or in tests with fake-indexeddb). */
export function getDb(): FitnessDB {
  if (!_db) _db = new FitnessDB();
  return _db;
}

/** Tests only: swap the database instance. */
export function __setDb(db: FitnessDB | null) {
  _db = db;
}
