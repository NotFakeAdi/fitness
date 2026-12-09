import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is optional. Sync is enabled only when both public env vars are set
 * (and the user is signed in). Without them the app is local-only and says so.
 *
 * NEXT_PUBLIC_ vars are inlined at build time, so they must be referenced
 * literally (no dynamic process.env[name] lookups).
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export function isSyncConfigured(): boolean {
  return URL.trim().length > 0 && ANON_KEY.trim().length > 0;
}

/** Public URL host for display (never the key). */
export function supabaseHost(): string | null {
  if (!isSyncConfigured()) return null;
  try {
    return new globalThis.URL(URL).host;
  } catch {
    return URL;
  }
}

/** While true, small requests use fetch keepalive so they survive page unload. */
let keepaliveMode = false;
export function setKeepalive(on: boolean) {
  keepaliveMode = on;
}

const KEEPALIVE_MAX_BODY = 60_000; // browsers cap keepalive bodies at 64 KiB in total

const syncFetch: typeof fetch = (input, init) => {
  if (keepaliveMode && init) {
    const body = init.body;
    const size = typeof body === "string" ? body.length : body ? Infinity : 0;
    if (size < KEEPALIVE_MAX_BODY) return fetch(input, { ...init, keepalive: true });
  }
  return fetch(input, init);
};

let client: SupabaseClient | null = null;

/** Browser-only singleton; null when not configured. Sessions persist in localStorage. */
export function getSupabase(): SupabaseClient | null {
  if (!isSyncConfigured() || typeof window === "undefined") return null;
  if (!client) {
    client = createClient(URL, ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "dusk-auth" },
      global: { fetch: syncFetch },
    });
  }
  return client;
}
