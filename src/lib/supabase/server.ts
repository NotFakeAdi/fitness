import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./config";

/**
 * Per-request Supabase client for Server Components, Server Actions and Route
 * Handlers, acting as the signed-in user (RLS applies). Validate the user with
 * `supabase.auth.getUser()`; never trust `getSession()` on the server.
 * Returns null when Supabase is not configured.
 */
export async function createServerSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) return null;
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(toSet) {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component (cookies are read-only there).
          // proxy.ts refreshes the session cookies, so this is safe to ignore.
        }
      },
    },
  });
}
