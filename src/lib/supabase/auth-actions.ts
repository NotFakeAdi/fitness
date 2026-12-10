"use server";
import { headers } from "next/headers";
import { z } from "zod";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "./server";
import { rejectIfSignupsPaused } from "./signup-gate";

export type AuthErrorCode = "revoked" | "signups_paused";

export type AuthActionResult =
  | { ok: true; redirectTo: string }
  | { ok: true; needsConfirmation: true }
  | { ok: true; message: string }
  | { ok: false; error: string; code?: AuthErrorCode };

const NOT_CONFIGURED = "Accounts are not set up in this build.";
const BAD_CREDENTIALS = "Email or password is incorrect.";
const RESET_SENT = "If an account exists for that email, we've sent a link to reset the password.";

const email = z.string().trim().toLowerCase().pipe(z.email({ message: "Enter a valid email address." }).max(254));
// bcrypt (Supabase Auth) only uses the first 72 bytes.
const newPassword = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.");
const anyPassword = z.string().min(1, "Enter your password.").max(200);
const nextPath = z.string().max(2000).nullish();
const origin = z.string().max(300);

/** Same-origin relative path only (no //host, no backslashes, no schemes). */
function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/dashboard";
  if (raw === "/login" || raw.startsWith("/login?") || raw.startsWith("/auth/")) return "/dashboard";
  return raw;
}

/**
 * The site origin for email links. Prefer the request's Origin header (Next
 * already checks it against Host for Server Actions); fall back to the value
 * the page sent. Supabase only follows redirect URLs on its allow list.
 */
async function siteOrigin(fromClient: string): Promise<string | null> {
  const h = await headers();
  for (const raw of [h.get("origin"), fromClient]) {
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      // try the next one
    }
  }
  return null;
}

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form and try again.";

function friendly(e: AuthError, fallback: string): string {
  if (e.status === 429 || e.code === "over_request_rate_limit" || e.code === "over_email_send_rate_limit") {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (e.code === "weak_password") return e.message || "That password is too weak. Try a longer one.";
  return fallback;
}

/** Best effort: never block sign-in on logging. */
async function logLogin(supabase: SupabaseClient) {
  try {
    await supabase.from("activity_logs").insert({ action: "login", metadata: { provider: "email", method: "password" } });
  } catch {
    // ignore
  }
}

/** Email + password sign-in. Sets the session cookies on success. */
export async function signInWithPassword(rawEmail: string, rawPassword: string, next?: string | null): Promise<AuthActionResult> {
  const parsed = z.object({ email, password: anyPassword, next: nextPath }).safeParse({ email: rawEmail, password: rawPassword, next });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createServerSupabase();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };

  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") return { ok: false, error: "Confirm your email first: open the link we sent to your inbox." };
    return { ok: false, error: error ? friendly(error, BAD_CREDENTIALS) : BAD_CREDENTIALS };
  }
  const user = data.user;

  const { data: profile } = await supabase.from("profiles").select("status, created_at").eq("id", user.id).maybeSingle();

  if (await rejectIfSignupsPaused(supabase, user, profile?.created_at)) {
    return { ok: false, code: "signups_paused", error: "New sign-ups are paused." };
  }
  if (profile?.status === "revoked") {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return { ok: false, code: "revoked", error: "Access to this account has been turned off." };
  }

  await logLogin(supabase);
  return { ok: true, redirectTo: safeNext(parsed.data.next) };
}

/**
 * Create an email + password account. Respects app_config.allow_signups.
 * With "Confirm email" on, Supabase returns no session and sends a link (which
 * lands on /auth/callback); with it off, the user is signed in right away.
 */
export async function signUpWithPassword(rawEmail: string, rawPassword: string, rawOrigin: string): Promise<AuthActionResult> {
  const parsed = z.object({ email, password: newPassword, origin }).safeParse({ email: rawEmail, password: rawPassword, origin: rawOrigin });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createServerSupabase();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };

  const { data: cfg } = await supabase.from("app_config").select("allow_signups").eq("id", 1).maybeSingle();
  if (cfg && cfg.allow_signups === false) {
    return { ok: false, code: "signups_paused", error: "New sign-ups are paused." };
  }

  const site = await siteOrigin(parsed.data.origin);
  if (!site) return { ok: false, error: "Could not work out this site's address. Reload the page and try again." };

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: `${site}/auth/callback` },
  });
  if (error) {
    // Only reported by Supabase when "Confirm email" is off; with it on, an
    // existing address looks like a normal sign-up (no account enumeration).
    if (error.code === "user_already_exists" || /already registered/i.test(error.message)) {
      return { ok: false, error: "An account with this email already exists. Sign in instead." };
    }
    if (error.code === "signup_disabled") return { ok: false, code: "signups_paused", error: "New sign-ups are paused." };
    return { ok: false, error: friendly(error, "Could not create the account. Please try again.") };
  }

  if (data.session) {
    await logLogin(supabase);
    return { ok: true, redirectTo: "/dashboard" };
  }
  return { ok: true, needsConfirmation: true };
}

/** Send a password-reset link. Always answers neutrally (no account enumeration). */
export async function sendPasswordReset(rawEmail: string, rawOrigin: string): Promise<AuthActionResult> {
  const parsed = z.object({ email, origin }).safeParse({ email: rawEmail, origin: rawOrigin });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createServerSupabase();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };

  const site = await siteOrigin(parsed.data.origin);
  if (!site) return { ok: false, error: "Could not work out this site's address. Reload the page and try again." };

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${site}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
  });
  if (error && (error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit")) {
    return { ok: false, error: "Too many attempts. Wait a minute and try again." };
  }
  if (error) console.error("[auth] resetPasswordForEmail", error.code ?? error.message);
  return { ok: true, message: RESET_SENT };
}
