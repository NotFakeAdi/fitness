import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkAdmin } from "./guard";

export type AdminContext = { admin: SupabaseClient; userId: string; email: string | null };

/**
 * Re-verifies the caller as an active admin with the user-scoped client, and
 * only then creates the service-role client. Every admin action and loader
 * goes through this; never create the admin client before it succeeds.
 */
export async function requireAdmin(): Promise<{ ok: true; ctx: AdminContext } | { ok: false; error: string }> {
  const check = await checkAdmin(await createServerSupabase());
  if (!check.ok) return check;
  return { ok: true, ctx: { admin: createAdminSupabase(), userId: check.userId, email: check.email } };
}
