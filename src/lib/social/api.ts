/**
 * Supabase calls for usernames and sharing (supabase/migrations/0005_social.sql).
 * Browser only. Every function throws SocialError with a message that can be
 * shown to the user as is.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getBrowserSupabase } from "../supabase/client";
import { isNetworkError, errorMessage } from "../sync/remote";
import { addDays } from "../time";
import { buildOverview, HISTORY_DAYS, liveActiveMs, NUTRITION_DAYS, pickLiveSession, RECENT_LIMIT } from "./overview";
import { scopesFromRow } from "./scopes";
import type {
  FriendOverview, IncomingShare, MyProfile, OutgoingShare, PublicProfile, ShareScopes,
  SharedBodyweightRow, SharedExerciseRow, SharedFoodEntryRow, SharedSessionExerciseRow, SharedSessionRow, SharedSetRow,
} from "./types";
import { normalizeUsername, validateDisplayName, validateUsername } from "./username";

export type SocialErrorCode = "not_configured" | "signed_out" | "offline" | "not_migrated" | "server";

export class SocialError extends Error {
  readonly code: SocialErrorCode;
  constructor(message: string, code: SocialErrorCode = "server") {
    super(message);
    this.name = "SocialError";
    this.code = code;
  }
}

interface PgErrorLike { message?: string; code?: string }

/** Map a PostgREST / network error to a user-facing SocialError. Exported for tests. */
export function toSocialError(e: unknown): SocialError {
  if (e instanceof SocialError) return e;
  if (isNetworkError(e) && !(e && typeof e === "object" && "code" in e && (e as PgErrorLike).code)) {
    return new SocialError("You're offline. Connect to see and change sharing.", "offline");
  }
  const err = (e ?? {}) as PgErrorLike;
  const code = err.code ?? "";
  // Function or column missing: 0005_social.sql has not been run on this project.
  if (code === "PGRST202" || code === "42883" || code === "42703" || code === "PGRST204" || code === "42P01") {
    return new SocialError("Sharing isn't set up on the server yet.", "not_migrated");
  }
  const msg = errorMessage(e) || "Something went wrong.";
  return new SocialError(msg, "server");
}

function client(): SupabaseClient {
  const sb = getBrowserSupabase();
  if (!sb) throw new SocialError("Accounts aren't set up on this version of Dusk.", "not_configured");
  return sb;
}

async function myId(sb: SupabaseClient): Promise<string> {
  const { data } = await sb.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new SocialError("Sign in to use sharing.", "signed_out");
  return id;
}

async function run<T>(p: PromiseLike<{ data: T | null; error: PgErrorLike | null }>): Promise<T | null> {
  let res: { data: T | null; error: PgErrorLike | null };
  try {
    res = await p;
  } catch (e) {
    throw toSocialError(e);
  }
  if (res.error) throw toSocialError(res.error);
  return res.data;
}

// ---------------------------------------------------------------- me

/** My username / display name. Null when signed out. */
export async function getMyProfile(): Promise<MyProfile | null> {
  const sb = client();
  const { data } = await sb.auth.getSession();
  const id = data.session?.user.id;
  if (!id) return null;
  const row = await run<{ id: string; username: string | null; display_name: string | null }>(
    sb.from("profiles").select("id, username, display_name").eq("id", id).maybeSingle(),
  );
  return { id, username: row?.username ?? null, displayName: row?.display_name ?? null };
}

/** Claim a permanent username. Returns the stored (lowercase) username. */
export async function claimUsername(username: string, displayName = ""): Promise<string> {
  const u = validateUsername(username);
  if (!u.ok) throw new SocialError(u.reason);
  const d = validateDisplayName(displayName);
  if (!d.ok) throw new SocialError(d.reason);
  const sb = client();
  await myId(sb);
  const out = await run<string>(sb.rpc("claim_username", { u: u.value, display: d.value }));
  return out ?? u.value;
}

export async function setDisplayName(displayName: string): Promise<void> {
  const d = validateDisplayName(displayName);
  if (!d.ok) throw new SocialError(d.reason);
  const sb = client();
  await myId(sb);
  await run(sb.rpc("set_display_name", { display: d.value }));
}

/** Exact username lookup (active users only). Null when no one has it. */
export async function lookupUsername(username: string): Promise<PublicProfile | null> {
  const u = normalizeUsername(username);
  if (!u) return null;
  const sb = client();
  const rows = await run<{ id: string; username: string; display_name: string | null }[]>(sb.rpc("lookup_username", { u }));
  const r = rows?.[0];
  return r ? { id: r.id, username: r.username, displayName: r.display_name } : null;
}

// ---------------------------------------------------------------- sharing (owner side)

export async function shareWith(username: string, scopes: ShareScopes): Promise<void> {
  const u = normalizeUsername(username);
  if (!u) throw new SocialError("Enter a username.");
  const sb = client();
  await myId(sb);
  await run(sb.rpc("share_with", { username: u, ...scopes }));
}

export async function updateShare(viewerId: string, scopes: ShareScopes): Promise<void> {
  const sb = client();
  const me = await myId(sb);
  await run(sb.from("shares").update({ ...scopes }).eq("owner_id", me).eq("viewer_id", viewerId));
}

export async function removeShare(viewerId: string): Promise<void> {
  const sb = client();
  const me = await myId(sb);
  await run(sb.from("shares").delete().eq("owner_id", me).eq("viewer_id", viewerId));
}

interface ScopeCols { workouts: boolean | null; live: boolean | null; body: boolean | null; nutrition: boolean | null }

export async function listMyShares(): Promise<OutgoingShare[]> {
  const sb = client();
  await myId(sb);
  const rows = await run<(ScopeCols & { viewer_id: string; username: string | null; display_name: string | null; created_at: string })[]>(
    sb.rpc("my_shares"),
  );
  return (rows ?? []).map((r) => ({
    id: r.viewer_id,
    username: r.username ?? "unknown",
    displayName: r.display_name,
    scopes: scopesFromRow(r),
    createdAt: r.created_at,
  }));
}

// ---------------------------------------------------------------- viewer side

export async function listSharedWithMe(): Promise<IncomingShare[]> {
  const sb = client();
  await myId(sb);
  const rows = await run<(ScopeCols & { id: string; username: string; display_name: string | null; shared_at: string })[]>(
    sb.rpc("my_viewable_profiles"),
  );
  return (rows ?? []).map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    scopes: scopesFromRow(r),
    sharedAt: r.shared_at,
  }));
}

/** The person behind @username if they share with me, else null. */
export async function getSharedProfile(username: string): Promise<IncomingShare | null> {
  const u = normalizeUsername(username);
  const all = await listSharedWithMe();
  return all.find((p) => p.username === u) ?? null;
}

/**
 * Which of these owners are training right now (one query for the People list).
 * Owners who did not grant live/workouts simply return no rows (RLS).
 */
export async function getLiveStatuses(ownerIds: string[], now = Date.now()): Promise<Map<string, LiveBadge>> {
  const out = new Map<string, LiveBadge>();
  if (!ownerIds.length) return out;
  const sb = client();
  await myId(sb);
  const rows = await run<(SharedSessionRow & { user_id: string })[]>(
    sb.from("sessions").select(`user_id, ${SESSION_COLS}`).in("user_id", ownerIds).is("deleted_at", null)
      .in("status", ["in_progress", "paused"]).order("updated_at", { ascending: false }).limit(50),
  );
  const byOwner = new Map<string, SharedSessionRow[]>();
  for (const r of rows ?? []) {
    const g = byOwner.get(r.user_id);
    if (g) g.push(r);
    else byOwner.set(r.user_id, [r]);
  }
  for (const [owner, list] of byOwner) {
    const live = pickLiveSession(list, now);
    if (live) out.set(owner, { sessionName: live.name, paused: live.status === "paused", activeMs: liveActiveMs(live, now) });
  }
  return out;
}

export interface LiveBadge { sessionName: string; paused: boolean; activeMs: number }

const SESSION_COLS ="id, name, date_key, status, started_at, ended_at, active_ms, segment_started_at, last_seen_at, current_exercise_id, updated_at";
const SET_COLS = "id, session_id, workout_exercise_id, exercise_id, sort_order, kind, weight, reps, completed_at";
const PAGE = 1000;
const MAX_SET_ROWS = 4000;

const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * Everything the friend page shows, read through the shared-read RLS policies.
 * Only the scopes the owner granted are queried; notes columns are never requested.
 */
export async function getFriendOverview(
  ownerId: string,
  opts: { scopes: ShareScopes; todayKey: string; now?: number },
): Promise<FriendOverview> {
  const sb = client();
  await myId(sb);
  const { scopes, todayKey } = opts;
  const now = opts.now ?? Date.now();
  const history = scopes.workouts;
  const live = scopes.live || scopes.workouts;
  const since = addDays(todayKey, -HISTORY_DAYS);
  const sinceIso = new Date(now - (HISTORY_DAYS + 1) * 86_400_000).toISOString();

  const liveQ = live
    ? run<SharedSessionRow[]>(
        sb.from("sessions").select(SESSION_COLS).eq("user_id", ownerId).is("deleted_at", null)
          .in("status", ["in_progress", "paused"]).order("updated_at", { ascending: false }).limit(3),
      )
    : Promise.resolve([] as SharedSessionRow[]);

  const sessionsQ = history
    ? run<SharedSessionRow[]>(
        sb.from("sessions").select(SESSION_COLS).eq("user_id", ownerId).is("deleted_at", null)
          .eq("status", "completed").gte("date_key", since)
          .order("date_key", { ascending: false }).limit(300),
      )
    : Promise.resolve([] as SharedSessionRow[]);

  const setsQ = history
    ? (async () => {
        const out: SharedSetRow[] = [];
        for (let from = 0; from < MAX_SET_ROWS; from += PAGE) {
          const page = await run<SharedSetRow[]>(
            sb.from("sets").select(SET_COLS).eq("user_id", ownerId).is("deleted_at", null)
              .gte("completed_at", sinceIso)
              .order("completed_at", { ascending: true }).order("id", { ascending: true })
              .range(from, from + PAGE - 1),
          );
          out.push(...(page ?? []));
          if (!page || page.length < PAGE) break;
        }
        return out;
      })()
    : Promise.resolve([] as SharedSetRow[]);

  const bodyQ = scopes.body
    ? run<SharedBodyweightRow[]>(
        sb.from("bodyweights").select("date_key, measured_at, weight_kg").eq("user_id", ownerId).is("deleted_at", null)
          .gte("date_key", addDays(todayKey, -180)).order("date_key", { ascending: true }).limit(PAGE),
      )
    : Promise.resolve(null);

  const foodQ = scopes.nutrition
    ? run<SharedFoodEntryRow[]>(
        sb.from("food_entries").select("date_key, quantity, unit, snapshot").eq("user_id", ownerId).is("deleted_at", null)
          .gte("date_key", addDays(todayKey, -(NUTRITION_DAYS - 1))).limit(PAGE),
      )
    : Promise.resolve(null);

  const [liveSessions, sessions, historySets, bodyweights, foodEntries] = await Promise.all([liveQ, sessionsQ, setsQ, bodyQ, foodQ]);

  // Second round: exercises of the live session and the most recent workouts, and the live session's sets.
  const liveIds = (liveSessions ?? []).map((s) => s.id);
  const recentIds = (sessions ?? []).slice(0, RECENT_LIMIT).map((s) => s.id);
  const weSessionIds = [...new Set([...liveIds, ...recentIds])];
  const [sessionExercises, liveSets] = await Promise.all([
    weSessionIds.length
      ? run<SharedSessionExerciseRow[]>(
          sb.from("session_exercises").select("id, session_id, exercise_id, sort_order").eq("user_id", ownerId)
            .is("deleted_at", null).in("session_id", weSessionIds).limit(PAGE),
        )
      : Promise.resolve([] as SharedSessionExerciseRow[]),
    liveIds.length
      ? run<SharedSetRow[]>(
          sb.from("sets").select(SET_COLS).eq("user_id", ownerId).is("deleted_at", null).in("session_id", liveIds).limit(PAGE),
        )
      : Promise.resolve([] as SharedSetRow[]),
  ]);

  const setById = new Map<string, SharedSetRow>();
  for (const s of [...(historySets ?? []), ...(liveSets ?? [])]) setById.set(s.id, s);
  const sets = [...setById.values()];

  const exerciseIds = [...new Set([...sets.map((s) => s.exercise_id), ...(sessionExercises ?? []).map((we) => we.exercise_id)])];
  const exercises: SharedExerciseRow[] = [];
  for (const ids of chunks(exerciseIds, 100)) {
    const rows = await run<SharedExerciseRow[]>(
      sb.from("exercises").select("id, name, load_type").eq("user_id", ownerId).in("id", ids),
    );
    exercises.push(...(rows ?? []));
  }

  return buildOverview({
    scopes,
    now,
    todayKey,
    liveSessions: liveSessions ?? [],
    sessions: sessions ?? [],
    sessionExercises: sessionExercises ?? [],
    sets,
    exercises,
    bodyweights: bodyweights ?? (scopes.body ? [] : null),
    foodEntries: foodEntries ?? (scopes.nutrition ? [] : null),
  });
}
