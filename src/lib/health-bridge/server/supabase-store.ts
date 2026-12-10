import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionMetrics } from "../../types";
import type { FoodEntryLite } from "./nutrition";
import {
  BRIDGE_DEVICE_ID,
  type BodyweightLite, type BridgeStore, type CardioLite, type HealthDailyRow, type PendingPull, type Row, type SessionLite,
} from "./store";

/** BridgeStore on the service-role client. Every query is filtered by user_id explicitly (RLS is bypassed). */

const SESSION_COLS = "id, created_at, rev, server_updated_at, deleted_at, status, name, date_key, started_at, ended_at, active_ms, metrics";
const CARDIO_COLS = "id, created_at, rev, server_updated_at, deleted_at, date_key, started_at, type, duration_min, distance_km, notes, metrics";
const BW_COLS = "id, created_at, rev, server_updated_at, deleted_at, date_key, measured_at, weight_kg, note";
const DAILY_COLS =
  "user_id, id, created_at, updated_at, deleted_at, rev, device_id, date_key, steps, active_kcal, walking_km, flights, resting_hr, hrv_ms, vo2max, body_fat_pct, sleep_min, source";
const FOOD_COLS = "date_key, logged_at, group_label, quantity, unit, snapshot, deleted_at";

const PAGE = 1000;
const IN_CHUNK = 100;
const WRITE_CHUNK = 200;

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export function supabaseBridgeStore(db: SupabaseClient): BridgeStore {
  /** All rows of a ranged query, paged past PostgREST's max-rows. */
  async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, what: string): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; from < 50_000; from += PAGE) {
      const rows = check(await build(from, from + PAGE - 1), what) as T[];
      out.push(...rows);
      if (rows.length < PAGE) break;
    }
    return out;
  }

  const changed = async <T>(table: string, cols: string, userId: string, after: string, limit: number) =>
    check(
      await db.from(table).select(cols).eq("user_id", userId).gt("server_updated_at", after)
        .order("server_updated_at", { ascending: true }).limit(limit),
      `${table} changes`,
    ) as unknown as T[];

  return {
    changedSessions: (u, after, limit) => changed<SessionLite>("sessions", SESSION_COLS, u, after, limit),
    changedCardio: (u, after, limit) => changed<CardioLite>("cardio", CARDIO_COLS, u, after, limit),
    changedBodyweights: (u, after, limit) => changed<BodyweightLite>("bodyweights", BW_COLS, u, after, limit),

    async latestBodyweightKg(u) {
      const rows = check(
        await db.from("bodyweights").select("weight_kg").eq("user_id", u).is("deleted_at", null)
          .order("measured_at", { ascending: false }).limit(1),
        "latest bodyweight",
      ) as { weight_kg: number }[];
      const kg = rows[0] ? Number(rows[0].weight_kg) : NaN;
      return kg > 0 ? kg : null;
    },

    foodEntriesBetween: (u, fromKey, toKey) =>
      all<FoodEntryLite>(
        (a, b) => db.from("food_entries").select(FOOD_COLS).eq("user_id", u).is("deleted_at", null)
          .gte("date_key", fromKey).lte("date_key", toKey).order("id").range(a, b),
        "food entries",
      ),

    async sentIds(u, ids) {
      const out = new Set<string>();
      for (const part of chunks([...new Set(ids)], IN_CHUNK)) {
        const rows = check(await db.from("health_sent").select("item_id").eq("user_id", u).in("item_id", part), "sent ids") as { item_id: string }[];
        for (const r of rows) out.add(r.item_id);
      }
      return out;
    },

    async setPending(u, pending: PendingPull) {
      check(await db.from("health_tokens").update({ pending }).eq("user_id", u), "set pending");
    },

    async healthDailyByIds(u, ids) {
      const out: HealthDailyRow[] = [];
      for (const part of chunks(ids, IN_CHUNK)) {
        out.push(...(check(await db.from("health_daily").select(DAILY_COLS).eq("user_id", u).in("id", part), "health_daily") as unknown as HealthDailyRow[]));
      }
      return out;
    },

    async upsertHealthDaily(rows) {
      for (const part of chunks(rows, WRITE_CHUNK)) {
        check(await db.from("health_daily").upsert(part, { onConflict: "user_id,id" }), "health_daily upsert");
      }
    },

    async bodyweightsOn(u, keys) {
      const out: BodyweightLite[] = [];
      for (const part of chunks(keys, IN_CHUNK)) {
        out.push(...(check(await db.from("bodyweights").select(BW_COLS).eq("user_id", u).in("date_key", part), "bodyweights") as unknown as BodyweightLite[]));
      }
      return out;
    },

    async upsertBodyweights(rows: Row[]) {
      for (const part of chunks(rows, WRITE_CHUNK)) {
        check(await db.from("bodyweights").upsert(part, { onConflict: "user_id,id" }), "bodyweights upsert");
      }
    },

    sessionsBetween: (u, fromKey, toKey) =>
      all<SessionLite>(
        (a, b) => db.from("sessions").select(SESSION_COLS).eq("user_id", u).gte("date_key", fromKey).lte("date_key", toKey).order("id").range(a, b),
        "sessions",
      ),
    cardioBetween: (u, fromKey, toKey) =>
      all<CardioLite>(
        (a, b) => db.from("cardio").select(CARDIO_COLS).eq("user_id", u).gte("date_key", fromKey).lte("date_key", toKey).order("id").range(a, b),
        "cardio",
      ),

    async insertSessions(rows) {
      for (const part of chunks(rows, WRITE_CHUNK)) check(await db.from("sessions").insert(part), "sessions insert");
    },
    async insertCardio(rows) {
      for (const part of chunks(rows, WRITE_CHUNK)) check(await db.from("cardio").insert(part), "cardio insert");
    },

    async updateSessionMetrics(u, id, prevRev, metrics: SessionMetrics, nowIso) {
      const rows = check(
        await db.from("sessions")
          .update({ metrics, rev: prevRev + 1, updated_at: nowIso, device_id: BRIDGE_DEVICE_ID })
          .eq("user_id", u).eq("id", id).eq("rev", prevRev).select("id"),
        "session update",
      ) as { id: string }[];
      return rows.length > 0;
    },

    async markPushed(u) {
      check(await db.from("health_tokens").update({ last_push_at: new Date().toISOString() }).eq("user_id", u), "mark pushed");
    },
  };
}
