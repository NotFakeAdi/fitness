import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, isSupabaseConfigured } from "./config";

let admin: SupabaseClient | null = null;

/**
 * Service-role client: bypasses RLS and grants. Server-only (route handlers,
 * server actions). Never import it from client code. Always verify the caller
 * (getUser / is admin) before using it on their behalf.
 */
export function createAdminSupabase(): SupabaseClient {
  if (admin) return admin;
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set. Add it to the server environment (never as a NEXT_PUBLIC_ variable).");
  }
  admin = createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return admin;
}
