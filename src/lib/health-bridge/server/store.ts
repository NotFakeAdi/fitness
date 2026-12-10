import type { SessionMetrics, WorkoutSession } from "../../types";
import type { FoodEntryLite } from "./nutrition";

/**
 * Data access the bridge needs, kept behind an interface so pull/push logic is testable
 * without a database. The Supabase implementation (service-role client) is in
 * ./supabase-store.ts; every method is scoped to one user id.
 */

/** Columns of public.sessions the bridge reads / writes. */
export interface SessionLite {
  id: string;
  created_at: string;
  rev: number;
  server_updated_at: string;
  deleted_at: string | null;
  status: WorkoutSession["status"];
  name: string;
  date_key: string;
  started_at: string | null;
  ended_at: string | null;
  active_ms: number;
  metrics?: SessionMetrics | null;
}

export interface CardioLite {
  id: string;
  created_at: string;
  rev: number;
  server_updated_at: string;
  deleted_at: string | null;
  date_key: string;
  started_at: string | null;
  type: string;
  duration_min: number;
  distance_km: number | null;
  notes: string;
  metrics?: SessionMetrics | null;
}

export interface BodyweightLite {
  id: string;
  created_at: string;
  rev: number;
  server_updated_at: string;
  deleted_at: string | null;
  date_key: string;
  measured_at: string;
  weight_kg: number;
  note: string;
}

export interface HealthDailyRow {
  user_id: string;
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  rev: number;
  device_id: string | null;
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

/** What a pull returned, promoted to "sent" by /api/health/ack (health_tokens.pending). */
export interface PendingPull {
  cursor: string;
  ids: string[];
  nutritionThrough: string | null;
}

/** A full row for insert/upsert (every NOT NULL column set). */
export type Row = Record<string, unknown>;

export interface BridgeStore {
  // pull
  changedSessions(userId: string, after: string, limit: number): Promise<SessionLite[]>;
  changedCardio(userId: string, after: string, limit: number): Promise<CardioLite[]>;
  changedBodyweights(userId: string, after: string, limit: number): Promise<BodyweightLite[]>;
  latestBodyweightKg(userId: string): Promise<number | null>;
  foodEntriesBetween(userId: string, fromKey: string, toKey: string): Promise<FoodEntryLite[]>;
  sentIds(userId: string, ids: string[]): Promise<Set<string>>;
  setPending(userId: string, pending: PendingPull): Promise<void>;

  // push
  healthDailyByIds(userId: string, ids: string[]): Promise<HealthDailyRow[]>;
  upsertHealthDaily(rows: HealthDailyRow[]): Promise<void>;
  bodyweightsOn(userId: string, dateKeys: string[]): Promise<BodyweightLite[]>;
  upsertBodyweights(rows: Row[]): Promise<void>;
  sessionsBetween(userId: string, fromKey: string, toKey: string): Promise<SessionLite[]>;
  cardioBetween(userId: string, fromKey: string, toKey: string): Promise<CardioLite[]>;
  insertSessions(rows: Row[]): Promise<void>;
  insertCardio(rows: Row[]): Promise<void>;
  /** Optimistic update: only when the row is still at `prevRev`. False when it changed meanwhile. */
  updateSessionMetrics(userId: string, id: string, prevRev: number, metrics: SessionMetrics, nowIso: string): Promise<boolean>;
  markPushed(userId: string): Promise<void>;
}

/** device_id on every row the bridge writes. No real device has it, so every device pulls them. */
export const BRIDGE_DEVICE_ID = "health-bridge";
/** Bodyweight note (and health_daily.source) for data that came from Apple Health; same as the export importer. */
export const HEALTH_NOTE = "Apple Health";
export const isFromHealthNote = (note: string | null | undefined) => (note ?? "").trim().startsWith(HEALTH_NOTE);

/** Imported from Health or Hevy (Hevy writes its workouts to Health itself): never echoed back. */
export function cameFromHealth(m: SessionMetrics | null | undefined): boolean {
  if (!m) return false;
  if (m.source === "apple_health" || m.source === "hevy") return true;
  return [m.externalId, ...(m.externalIds ?? [])].some((id) => typeof id === "string" && id.startsWith("health:"));
}

/** Every source id a row is known by: metrics.externalId plus metrics.externalIds. */
export function idsOf(m: SessionMetrics | null | undefined): string[] {
  if (!m) return [];
  const out = m.externalIds ? [...m.externalIds] : [];
  if (m.externalId) out.push(m.externalId);
  return out;
}
