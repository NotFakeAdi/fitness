// Types for supabase/migrations/0005_social.sql (usernames, shares) and the
// friend overview built from shared rows.

import type { DateKey, LoadType, WorkoutStatus } from "../types";

export const SHARE_SCOPES = ["workouts", "live", "body", "nutrition"] as const;
export type ShareScope = (typeof SHARE_SCOPES)[number];
export type ShareScopes = Record<ShareScope, boolean>;

/** The signed-in user's own public identity. username null = not claimed yet. */
export interface MyProfile {
  id: string;
  username: string | null;
  displayName: string | null;
}

/** What lookup_username() returns. Never includes email. */
export interface PublicProfile {
  id: string;
  username: string;
  displayName: string | null;
}

/** Someone I share with (owner side). */
export interface OutgoingShare extends PublicProfile {
  scopes: ShareScopes;
  createdAt: string;
}

/** Someone who shares with me (viewer side). */
export interface IncomingShare extends PublicProfile {
  scopes: ShareScopes;
  sharedAt: string;
}

// ---------------------------------------------------------------- remote rows (only the columns we request)

export interface SharedSessionRow {
  id: string;
  name: string;
  date_key: DateKey;
  status: WorkoutStatus;
  started_at: string | null;
  ended_at: string | null;
  active_ms: number;
  segment_started_at: string | null;
  last_seen_at: string | null;
  current_exercise_id: string | null;
  updated_at: string;
}

export interface SharedSessionExerciseRow {
  id: string;
  session_id: string;
  exercise_id: string;
  sort_order: number;
}

export interface SharedSetRow {
  id: string;
  session_id: string;
  workout_exercise_id: string;
  exercise_id: string;
  sort_order: number;
  kind: "warmup" | "top" | "backoff" | "working";
  weight: number | null;
  reps: number | null;
  completed_at: string | null;
}

export interface SharedExerciseRow {
  id: string;
  name: string;
  load_type: LoadType;
}

export interface SharedBodyweightRow {
  date_key: DateKey;
  measured_at: string;
  weight_kg: number;
}

export interface SharedFoodEntryRow {
  date_key: DateKey;
  quantity: number;
  unit: string;
  snapshot: unknown;
}

// ---------------------------------------------------------------- overview

export interface LiveSession {
  sessionId: string;
  name: string;
  status: "in_progress" | "paused";
  startedAt: string | null;
  /** Active (not paused) time so far, ms, at `now`. */
  activeMs: number;
  exerciseName: string | null;
  /** 1-based set they are on (or the last one when all are done). */
  setNumber: number | null;
  setTotal: number | null;
}

export interface OverviewSet {
  weight: number | null;
  reps: number | null;
  kind: SharedSetRow["kind"];
  done: boolean;
}

export interface OverviewExercise {
  exerciseId: string;
  name: string;
  sets: OverviewSet[];
}

export interface RecentSession {
  id: string;
  name: string;
  dateKey: DateKey;
  durationMs: number;
  /** kg x reps of completed working sets (assisted excluded). */
  volumeKg: number;
  workingSets: number;
  /** Best set per exercise (by e1RM, else weight), heaviest first, at most 3. */
  topSets: { name: string; weight: number; reps: number }[];
  /** Filled only for sessions whose sets were loaded. */
  exercises: OverviewExercise[];
}

export interface PrEntry {
  exerciseId: string;
  name: string;
  e1rm: number;
  weight: number;
  reps: number;
  dateKey: DateKey | null;
}

export interface WeekCount {
  weekStart: DateKey;
  sessions: number;
}

export interface NutritionDay {
  dateKey: DateKey;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  entries: number;
}

export interface FriendOverview {
  scopes: ShareScopes;
  live: LiveSession | null;
  lastTrainedAt: string | null;
  lastTrainedDateKey: DateKey | null;
  recent: RecentSession[];
  prs: PrEntry[];
  weeks: WeekCount[];
  bodyweight: { dateKey: DateKey; weightKg: number }[] | null;
  nutrition: NutritionDay[] | null;
}
