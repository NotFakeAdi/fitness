import type { SupabaseClient } from "@supabase/supabase-js";
import { getBrowserSupabase, setKeepalive } from "../supabase/client";
import { SUPABASE_URL, isSupabaseConfigured } from "../supabase/config";

/**
 * Supabase is optional. Sync is enabled only when both public env vars are set
 * (and the user is signed in). Without them the app is local-only and says so.
 *
 * Sync uses the same cookie-session browser client as sign-in and proxy.ts
 * (src/lib/supabase/client.ts), so one session serves both.
 */
export function isSyncConfigured(): boolean {
  return isSupabaseConfigured();
}

/** Public URL host for display (never the key). */
export function supabaseHost(): string | null {
  if (!isSyncConfigured()) return null;
  try {
    return new globalThis.URL(SUPABASE_URL).host;
  } catch {
    return SUPABASE_URL;
  }
}

export { setKeepalive };

/** Browser-only singleton; null when not configured. */
export function getSupabase(): SupabaseClient | null {
  return getBrowserSupabase();
}
