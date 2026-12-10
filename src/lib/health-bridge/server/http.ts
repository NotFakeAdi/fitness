import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { DEFAULT_TZ } from "@/lib/time";
import { isValidTimeZone } from "./parse";
import { bearerToken, hashToken } from "./token";

/** Requests per token per rolling hour, all /api/health endpoints together. */
export const RATE_LIMIT_PER_HOUR = 120;

const NO_STORE = { "Cache-Control": "no-store, max-age=0", "Content-Type": "application/json; charset=utf-8" };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...NO_STORE, ...headers } });
}

export const errorJson = (status: number, error: string, message: string, headers: Record<string, string> = {}) =>
  json({ ok: false, error, message }, status, headers);

export interface BridgeAuth {
  userId: string;
  pullCursor: string;
  backfillFrom: string;
  nutritionThrough: string | null;
  /** Settings timezone, else the app default. */
  timeZone: string;
}

interface AuthRow {
  user_id: string;
  pull_cursor: string;
  backfill_from: string;
  nutrition_through: string | null;
  timezone: string | null;
  allowed: boolean;
}

/** Resolve the bearer token to a user (and count the request). A Response means stop and return it. */
export async function authenticate(request: Request): Promise<{ auth: BridgeAuth; db: SupabaseClient } | Response> {
  if (!isSupabaseConfigured() || !(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim()) {
    return errorJson(503, "not_configured", "Cloud sync is not set up on this server.");
  }
  const token = bearerToken(request.headers.get("authorization"));
  const unauthorized = () =>
    errorJson(401, "unauthorized", "Missing or invalid token. Create one in Dusk: Settings → Apple Health.", { "WWW-Authenticate": 'Bearer realm="dusk"' });
  if (!token) return unauthorized();

  const db = createAdminSupabase();
  const { data, error } = await db.rpc("health_token_auth", { p_hash: hashToken(token), p_limit: RATE_LIMIT_PER_HOUR });
  if (error) throw new Error(`health_token_auth: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as AuthRow | undefined;
  if (!row?.user_id) return unauthorized();
  if (!row.allowed) {
    return errorJson(429, "rate_limited", `Too many requests: at most ${RATE_LIMIT_PER_HOUR} per hour. Try again later.`, { "Retry-After": "600" });
  }
  return {
    db,
    auth: {
      userId: row.user_id,
      pullCursor: row.pull_cursor,
      backfillFrom: row.backfill_from,
      nutritionThrough: row.nutrition_through,
      timeZone: isValidTimeZone(row.timezone) ? row.timezone : DEFAULT_TZ,
    },
  };
}

/** Request body as text, refusing anything over `maxBytes` (checked on the header and the actual bytes). */
export async function readBody(request: Request, maxBytes: number): Promise<string | Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return errorJson(413, "too_large", `Body over ${Math.round(maxBytes / 1024)} KB.`);
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) return errorJson(413, "too_large", `Body over ${Math.round(maxBytes / 1024)} KB.`);
  return new TextDecoder().decode(buf);
}

export function serverError(where: string, e: unknown): Response {
  console.error(`[health-bridge] ${where}:`, e instanceof Error ? e.message : e);
  return errorJson(500, "server_error", "Something went wrong. Try again later.");
}
