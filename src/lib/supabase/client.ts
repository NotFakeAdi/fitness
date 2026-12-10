import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./config";

/** While true, small requests use fetch keepalive so they survive page unload (sync's last push). */
let keepaliveMode = false;
export function setKeepalive(on: boolean) {
  keepaliveMode = on;
}

const KEEPALIVE_MAX_BODY = 60_000; // browsers cap keepalive bodies at 64 KiB in total

const keepaliveFetch: typeof fetch = (input, init) => {
  if (keepaliveMode && init) {
    const body = init.body;
    const size = typeof body === "string" ? body.length : body ? Infinity : 0;
    if (size < KEEPALIVE_MAX_BODY) return fetch(input, { ...init, keepalive: true });
  }
  return fetch(input, init);
};

let client: SupabaseClient | null = null;

/**
 * The one browser Supabase client (auth, sync, profile reads). The session
 * lives in cookies, so proxy.ts and server code see the same sign-in.
 * Null on the server or when Supabase is not configured.
 */
export function getBrowserSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured() || typeof window === "undefined") return null;
  if (!client) {
    client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: keepaliveFetch },
    });
  }
  return client;
}
