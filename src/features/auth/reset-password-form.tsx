"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Button, Card, Label, buttonClass } from "@/components/ui";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { PasswordInput } from "./password-input";

const MIN_PASSWORD = 8;

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-8 flex items-center justify-center gap-2.5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-rose to-plum text-base font-black text-peach shadow-lg">D</span>
        <span className="text-2xl font-bold tracking-tight text-ink">Dusk</span>
      </Link>
      <Card className="p-6 sm:p-7">
        <h1 className="text-xl font-bold tracking-tight text-ink">{title}</h1>
        {children}
      </Card>
    </main>
  );
}

/**
 * Shown on /reset-password. `state` comes from the server: "ready" when a
 * (recovery) session is signed in, otherwise why the form can't be used.
 */
export function ResetPasswordForm({ state, email }: { state: "ready" | "signed_out" | "not_configured"; email: string | null }) {
  const ids = React.useId();
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const errorId = `${ids}-error`;
  const hintId = `${ids}-hint`;

  if (state === "not_configured") {
    return (
      <Shell title="Nothing to reset here">
        <p className="mt-2 text-sm text-muted">Accounts are not set up in this build, so there is no password to change. Everything you log is stored in this browser.</p>
        <Link href="/dashboard" className={buttonClass("primary", "lg", "mt-6 w-full")}>
          Open Dusk
        </Link>
      </Shell>
    );
  }

  if (state === "signed_out") {
    return (
      <Shell title="Open your reset link first">
        <p className="mt-2 text-sm text-muted">
          You are not signed in, or the link has expired. Open the latest reset link from your email on this device, or ask for a new one from
          the sign-in page under Forgot password?
        </p>
        <Link href="/login" className={buttonClass("primary", "lg", "mt-6 w-full")}>
          Go to sign in
        </Link>
      </Shell>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("The two passwords do not match.");
    const sb = getBrowserSupabase();
    if (!sb) return setError("Accounts are not set up in this build.");
    setBusy(true);
    try {
      const { error: e2 } = await sb.auth.updateUser({ password });
      if (e2) {
        setError(
          e2.code === "same_password"
            ? "Choose a password that is different from your current one."
            : e2.code === "weak_password"
              ? e2.message || "That password is too weak. Try a longer one."
              : e2.code === "session_not_found" || e2.status === 401 || e2.status === 403
                ? "Your reset link has expired. Ask for a new one from the sign-in page."
                : e2.message,
        );
        setBusy(false);
        return;
      }
      router.replace("/dashboard");
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <Shell title="Choose a new password">
      <p className="mt-2 flex items-center gap-2 text-sm text-muted">
        <KeyRound className="h-4 w-4 shrink-0 text-peach" aria-hidden />
        <span>{email ? <>For <span className="font-medium text-ink">{email}</span></> : "For your Dusk account"}</span>
      </p>
      <form className="mt-5 space-y-4" onSubmit={(e) => void onSubmit(e)}>
        {/* Lets password managers save the new password against the right account. */}
        {email && <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />}
        <div>
          <Label>
            <label htmlFor={`${ids}-new`}>New password</label>
          </Label>
          <PasswordInput
            id={`${ids}-new`}
            name="new-password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={MIN_PASSWORD}
            invalid={!!error}
            describedBy={[hintId, error ? errorId : null].filter(Boolean).join(" ")}
          />
          <p id={hintId} className="mt-1.5 text-xs text-muted">
            At least {MIN_PASSWORD} characters.
          </p>
        </div>
        <div>
          <Label>
            <label htmlFor={`${ids}-confirm`}>Confirm new password</label>
          </Label>
          <PasswordInput
            id={`${ids}-confirm`}
            name="confirm-password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            minLength={MIN_PASSWORD}
            invalid={!!error}
            describedBy={error ? errorId : undefined}
          />
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </Shell>
  );
}
