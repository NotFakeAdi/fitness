// Admin check against a user-scoped Supabase client. Kept free of
// "server-only" / next imports so it can be unit tested with a mocked client.
import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminCheck = { ok: true; userId: string; email: string | null } | { ok: false; error: string };

type ClientLike = Pick<SupabaseClient, "auth" | "from">;

/**
 * Verifies the caller with auth.getUser() (validated by the Auth server, not
 * the cookie alone) and requires profiles.role = 'admin' and status = 'active'.
 */
export async function checkAdmin(client: ClientLike | null): Promise<AdminCheck> {
  if (!client) return { ok: false, error: "Accounts are not set up in this build." };
  const { data, error } = await client.auth.getUser();
  const user = error ? null : data?.user;
  if (!user) return { ok: false, error: "You are not signed in." };
  const { data: profile, error: pErr } = await client
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .maybeSingle<{ role: string; status: string }>();
  if (pErr || !profile) return { ok: false, error: "Could not load your profile." };
  if (profile.role !== "admin" || profile.status !== "active") return { ok: false, error: "Admins only." };
  return { ok: true, userId: user.id, email: user.email ?? null };
}
