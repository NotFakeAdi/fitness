import type { Metadata } from "next";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUserAndProfile } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Reset password", robots: { index: false, follow: false } };

/**
 * Password-reset links go through /auth/callback (code exchange, revoked
 * check) and land here signed in with a recovery session.
 */
export default async function ResetPasswordPage() {
  if (!isSupabaseConfigured()) return <ResetPasswordForm state="not_configured" email={null} />;
  const { user, profile } = await getCurrentUserAndProfile();
  const ready = !!user && profile?.status !== "revoked";
  return <ResetPasswordForm state={ready ? "ready" : "signed_out"} email={ready ? (user?.email ?? null) : null} />;
}
