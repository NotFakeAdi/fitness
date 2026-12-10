import type { SupabaseClient } from "@supabase/supabase-js";
import type { BaseRow } from "./mappers";

/**
 * What the sync engine needs from the server. The Supabase adapter below is the
 * real one; tests use an in-memory fake. Keeping the engine on this interface
 * means it can be tested without a network.
 */
export interface SyncRemote {
  /** Idempotent upsert keyed by (user_id, id). Throws RemoteError on failure. */
  upsert(table: string, rows: BaseRow[]): Promise<void>;
  /**
   * Rows with server_updated_at strictly greater than `since` (all rows when
   * null), ordered by server_updated_at then id, at most `limit` rows.
   */
  pullSince(table: string, since: string | null, limit: number): Promise<BaseRow[]>;
}

export class RemoteError extends Error {
  /** True when the request never reached the server (offline, DNS, CORS). */
  readonly network: boolean;
  /** True when the server has no such table yet (a migration has not been run). */
  readonly missingTable: boolean;
  constructor(message: string, network = false, missingTable = false) {
    super(message);
    this.name = "RemoteError";
    this.network = network;
    this.missingTable = missingTable;
  }
}

/** PostgREST "table not in schema cache" (PGRST205) or Postgres "relation does not exist" (42P01). */
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);
const MISSING_TABLE_RE = /could not find the table|relation "?[\w.]+"? does not exist/i;

/**
 * True when the remote table does not exist yet. Sync skips such a table (keeping
 * its pending changes queued) so a project that has not run a newer migration
 * still syncs every other table.
 */
export function isMissingTableError(e: unknown): boolean {
  if (e instanceof RemoteError) return e.missingTable;
  const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
  return MISSING_TABLE_CODES.has(code) || MISSING_TABLE_RE.test(errorMessage(e));
}

const NETWORK_RE = /failed to fetch|networkerror|network request failed|fetch failed|load failed|err_internet|timed? ?out|aborted/i;

export function isNetworkError(e: unknown): boolean {
  if (e instanceof RemoteError) return e.network;
  if (e instanceof TypeError) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return NETWORK_RE.test(msg);
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

interface PgError { message: string; code?: string; details?: string | null; hint?: string | null }

function toRemoteError(table: string, err: PgError): RemoteError {
  const network = !err.code && NETWORK_RE.test(err.message);
  const missing = MISSING_TABLE_CODES.has(err.code ?? "") || MISSING_TABLE_RE.test(err.message);
  const detail = [err.message, err.details, err.hint].filter(Boolean).join(" · ");
  return new RemoteError(`${table}: ${detail}${err.code ? ` (${err.code})` : ""}`, network, missing);
}

/** Supabase (PostgREST) implementation. `userId` is stamped on every pushed row. */
export function createSupabaseRemote(client: SupabaseClient, userId: string): SyncRemote {
  return {
    async upsert(table, rows) {
      if (rows.length === 0) return;
      const payload = rows.map((r) => {
        // Never send server-owned columns.
        const { server_updated_at: _s, ...rest } = r;
        void _s;
        return { ...rest, user_id: userId };
      });
      const { error } = await client.from(table).upsert(payload, { onConflict: "user_id,id" });
      if (error) throw toRemoteError(table, error);
    },
    async pullSince(table, since, limit) {
      let q = client.from(table).select("*").eq("user_id", userId);
      if (since) q = q.gt("server_updated_at", since);
      const { data, error } = await q
        .order("server_updated_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(limit);
      if (error) throw toRemoteError(table, error);
      return (data ?? []) as BaseRow[];
    },
  };
}
