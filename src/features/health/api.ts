"use client";
/**
 * Apple Health bridge: the personal token RPCs (server side in supabase migration 0007).
 * Only the token's hash is stored; the plaintext comes back once from create_health_token().
 */
import { getBrowserSupabase } from "@/lib/supabase/client";

export interface HealthBridgeStatus {
  hasToken: boolean;
  createdAt: string | null;
  lastPullAt: string | null;
  lastPushAt: string | null;
}

interface StatusRow { has_token?: boolean | null; created_at?: string | null; last_pull_at?: string | null; last_push_at?: string | null }

function client() {
  const sb = getBrowserSupabase();
  if (!sb) throw new Error("Accounts are not set up in this build.");
  return sb;
}

function friendly(e: { message: string; code?: string }): Error {
  // PGRST202: function not found (migration 0007 not run yet).
  if (e.code === "PGRST202" || /could not find the function/i.test(e.message)) {
    return new Error("Apple Health is not set up on the server yet (database migration 0007).");
  }
  return new Error(e.message);
}

export async function fetchHealthStatus(): Promise<HealthBridgeStatus> {
  const { data, error } = await client().rpc("health_bridge_status");
  if (error) throw friendly(error);
  const row = (Array.isArray(data) ? data[0] : data) as StatusRow | null | undefined;
  return {
    hasToken: row?.has_token === true,
    createdAt: row?.created_at ?? null,
    lastPullAt: row?.last_pull_at ?? null,
    lastPushAt: row?.last_push_at ?? null,
  };
}

/** Creates (or replaces) the token. The plaintext is returned once and never again. */
export async function createHealthToken(): Promise<string> {
  const { data, error } = await client().rpc("create_health_token");
  if (error) throw friendly(error);
  const v = (Array.isArray(data) ? data[0] : data) as unknown;
  const token = typeof v === "string" ? v : v && typeof v === "object" && "token" in v ? String((v as { token: unknown }).token) : "";
  if (!token) throw new Error("The server did not return a token.");
  return token;
}

export async function revokeHealthToken(): Promise<void> {
  const { error } = await client().rpc("revoke_health_token");
  if (error) throw friendly(error);
}
