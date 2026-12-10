import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminSupabase } from "./admin";

/** An account created (or whose email was confirmed) this recently, with no earlier login, is a brand-new sign-up. */
const NEW_ACCOUNT_WINDOW_MS = 2 * 60_000;

const isRecent = (iso: string | null | undefined) => !!iso && Date.now() - new Date(iso).getTime() < NEW_ACCOUNT_WINDOW_MS;

/**
 * "Sign-ups paused" gate, shared by the OAuth / email-link callback and the
 * password sign-in action. A brand-new account is one that was created, or
 * confirmed its email, within the window and has no earlier 'login' activity.
 * The email_confirmed_at check covers confirmation links opened long after
 * signing up. When sign-ups are paused such an account is signed out and
 * removed (profile cascades); without the service key it stays but cannot get
 * past this check. Returns true when the sign-in was rejected.
 */
export async function rejectIfSignupsPaused(supabase: SupabaseClient, user: User, profileCreatedAt?: string | null): Promise<boolean> {
  if (!isRecent(profileCreatedAt ?? user.created_at) && !isRecent(user.email_confirmed_at)) return false;

  let admin: SupabaseClient | null = null;
  try {
    admin = createAdminSupabase();
  } catch (e) {
    console.error("[signup-gate]", e instanceof Error ? e.message : e);
  }

  if (admin) {
    const { count } = await admin
      .from("activity_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("action", "login");
    if ((count ?? 0) > 0) return false;
  }

  const { data: cfg } = await supabase.from("app_config").select("allow_signups").eq("id", 1).maybeSingle();
  if (!cfg || cfg.allow_signups !== false) return false;

  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  if (admin) await admin.auth.admin.deleteUser(user.id).catch(() => {});
  return true;
}
