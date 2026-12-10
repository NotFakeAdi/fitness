import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { rejectIfSignupsPaused } from "@/lib/supabase/signup-gate";

/** Same-origin relative path only (no //host, no backslashes, no schemes). */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/dashboard";
  if (raw === "/login" || raw.startsWith("/login?") || raw.startsWith("/auth/")) return "/dashboard";
  return raw;
}

/**
 * Google OAuth, email-confirmation and password-reset links land here with
 * ?code=…&next=…: exchange the code for a cookie session, enforce "sign-ups
 * paused" for brand-new accounts and "revoked" for blocked ones, record the
 * login, then continue to `next`.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  const fail = (code: "auth_failed" | "signups_paused" | "revoked") => go(`/login?error=${code}`);

  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (!code || url.searchParams.has("error")) return fail("auth_failed");

  const supabase = await createServerSupabase();
  if (!supabase) return go("/dashboard");

  const { data: exchanged, error } = await supabase.auth.exchangeCodeForSession(code);
  const user = exchanged.user;
  if (error || !user) return fail("auth_failed");

  // Own profile row (RLS allows reading it, even when revoked).
  const { data: profile } = await supabase.from("profiles").select("status, created_at").eq("id", user.id).maybeSingle();

  // Brand-new account (Google or a just-confirmed email) while sign-ups are paused.
  if (await rejectIfSignupsPaused(supabase, user, profile?.created_at)) return fail("signups_paused");

  if (profile?.status === "revoked") {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return fail("revoked");
  }

  // Best effort: never block sign-in on logging.
  try {
    const provider = user.app_metadata?.provider ?? null;
    await supabase.from("activity_logs").insert({ action: "login", metadata: { provider, method: provider === "email" ? "email_link" : "oauth" } });
  } catch {
    // ignore
  }

  return go(next);
}
