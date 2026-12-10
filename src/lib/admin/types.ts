// Row types for supabase/migrations/0002_auth_admin.sql.

export type ProfileRole = "user" | "admin";
export type ProfileStatus = "active" | "revoked";

export interface Profile {
  id: string;
  email: string | null;
  role: ProfileRole;
  status: ProfileStatus;
  onboarded: boolean;
  created_at: string;
  updated_at: string;
}

export interface AppConfig {
  id: 1;
  allow_signups: boolean;
  broadcast_message: string | null;
  broadcast_updated_at: string | null;
}

export const ACTIVITY_ACTIONS = [
  "login",
  "workout_finished",
  "sync_completed",
  "food_logged",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export interface ActivityLogRow {
  id: number;
  user_id: string;
  action: ActivityAction;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ErrorLogRow {
  id: number;
  user_id: string | null;
  /** 1..200 chars */
  source: string;
  /** 1..4000 chars: truncate before insert */
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface FeedbackRow {
  id: number;
  user_id: string;
  /** 1..4000 chars */
  message: string;
  route: string | null;
  device_info: Record<string, unknown>;
  created_at: string;
}

/** Limits enforced by CHECK constraints in 0002. */
export const FEEDBACK_MAX_CHARS = 4000;
export const ERROR_MESSAGE_MAX_CHARS = 4000;
export const ERROR_SOURCE_MAX_CHARS = 200;
