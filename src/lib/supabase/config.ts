/**
 * Supabase is optional. With both public env vars unset the app runs
 * local-only: no sign-in, no proxy redirects, no sync.
 *
 * NEXT_PUBLIC_ vars are inlined at build time, so they must be referenced
 * literally (no dynamic process.env[name] lookups).
 */
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
export const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

export function isSupabaseConfigured(): boolean {
  return SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;
}
