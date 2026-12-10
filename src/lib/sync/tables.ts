import type {
  BodyweightEntry, CardioEntry, CheckIn, Exercise, HealthDaily, Food, FoodEntry, MeasurementEntry, Program,
  Recommendation, SavedMeal, Settings, SyncedRecord, TableName, WorkoutExercise, WorkoutSession, WorkoutSet,
} from "../types";

/** Local record type for every synced table. */
export interface SyncRecordMap {
  settings: Settings;
  exercises: Exercise;
  programs: Program;
  sessions: WorkoutSession;
  sessionExercises: WorkoutExercise;
  sets: WorkoutSet;
  recommendations: Recommendation;
  foods: Food;
  meals: SavedMeal;
  foodEntries: FoodEntry;
  bodyweights: BodyweightEntry;
  measurements: MeasurementEntry;
  cardio: CardioEntry;
  checkins: CheckIn;
  healthDaily: HealthDaily;
}

export type SyncTable = keyof SyncRecordMap;

/**
 * Synced tables in dependency order: parents before children. Push drains the
 * outbox in this order so foreign keys on the server are always satisfied.
 * Photos are deliberately absent (local-only blobs).
 */
export const SYNC_TABLES: SyncTable[] = [
  "settings",
  "exercises",
  "programs",
  "foods",
  "meals",
  "sessions",
  "sessionExercises",
  "sets",
  "recommendations",
  "foodEntries",
  "bodyweights",
  "measurements",
  "cardio",
  "checkins",
  // Written by the Apple Health bridge (server, migration 0007); read-only here.
  "healthDaily",
];

/** Postgres table name for each local table. */
export const REMOTE_TABLE: Record<SyncTable, string> = {
  settings: "settings",
  exercises: "exercises",
  programs: "programs",
  foods: "foods",
  meals: "meals",
  sessions: "sessions",
  sessionExercises: "session_exercises",
  sets: "sets",
  recommendations: "recommendations",
  foodEntries: "food_entries",
  bodyweights: "bodyweights",
  measurements: "measurements",
  cardio: "cardio",
  checkins: "checkins",
  healthDaily: "health_daily",
};

export const isSyncTable = (t: TableName | string): t is SyncTable =>
  (SYNC_TABLES as string[]).includes(t);

export const tableRank = (t: TableName | string): number => {
  const i = (SYNC_TABLES as string[]).indexOf(t);
  return i === -1 ? SYNC_TABLES.length : i;
};

/** Human labels for the UI. */
export const TABLE_LABEL: Record<TableName, string> = {
  settings: "Settings",
  exercises: "Exercises",
  programs: "Programmes",
  sessions: "Workouts",
  sessionExercises: "Workout exercises",
  sets: "Sets",
  recommendations: "Recommendations",
  foods: "Foods",
  foodEntries: "Food log",
  meals: "Saved meals",
  bodyweights: "Bodyweight",
  measurements: "Measurements",
  photos: "Progress photos",
  cardio: "Cardio",
  checkins: "Check-ins",
  healthDaily: "Apple Health",
};

export type AnyRecord = SyncedRecord & Record<string, unknown>;
