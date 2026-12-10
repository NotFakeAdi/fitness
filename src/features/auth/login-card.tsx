"use client";
import * as React from "react";
import Link from "next/link";
import { CloudOff, MailCheck } from "lucide-react";
import { Button, Card, Input, Label, Segmented, buttonClass } from "@/components/ui";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { sendPasswordReset, signInWithPassword, signUpWithPassword } from "@/lib/supabase/auth-actions";
import { safeNextPath } from "@/lib/supabase/safe-next";
import { PasswordInput } from "./password-input";

export type LoginError = "revoked" | "signups_paused" | "auth_failed";

const MESSAGES: Record<LoginError, { title: string; body: string }> = {
  revoked: {
    title: "Access to this account has been turned off",
    body: "You have been signed out. If you think this is a mistake, contact the person who runs this Dusk.",
  },
  signups_paused: {
    title: "New sign-ups are paused",
    body: "Dusk is not accepting new accounts right now, so no account was created. Existing accounts can still sign in.",
  },
  auth_failed: {
    title: "Sign-in did not complete",
    body: "Sign-in was cancelled or the link has expired. Please try again. If you just confirmed your email, sign in with your password.",
  },
};

type Mode = "signin" | "signup" | "reset";

const MIN_PASSWORD = 8;

/** Only same-origin relative paths are passed on (see safe-next.ts). */
const safeNext = safeNextPath;

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function LoginCard({ error, next }: { error: LoginError | null; next: string | null }) {
  const configured = isSupabaseConfigured();
  const ids = React.useId();
  const [mode, setMode] = React.useState<Mode>("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState<"form" | "google" | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [code, setCode] = React.useState<LoginError | null>(null);
  const [done, setDone] = React.useState<{ kind: "confirm" | "reset"; text: string } | null>(null);
  const [googleError, setGoogleError] = React.useState<string | null>(null);

  const notice = code ?? error;
  const message = notice ? MESSAGES[notice] : null;
  const errorId = `${ids}-error`;
  const hintId = `${ids}-hint`;

  function switchMode(m: Mode) {
    setMode(m);
    setFormError(null);
    setDone(null);
    setCode(null);
  }

  async function signInGoogle() {
    const sb = getBrowserSupabase();
    if (!sb) return;
    setBusy("google");
    setGoogleError(null);
    const redirectTo = `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`;
    const { error: e } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (e) {
      setGoogleError(e.message);
      setBusy(null);
    }
    // On success the browser navigates to Google; keep the button busy.
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setCode(null);
    setDone(null);
    if (mode === "signup" && password.length < MIN_PASSWORD) {
      setFormError(`Use at least ${MIN_PASSWORD} characters for your password.`);
      return;
    }
    setBusy("form");
    try {
      const res =
        mode === "signin"
          ? await signInWithPassword(email, password, safeNext(next))
          : mode === "signup"
            ? await signUpWithPassword(email, password, location.origin)
            : await sendPasswordReset(email, location.origin);

      if (!res.ok) {
        if (res.code) setCode(res.code);
        else setFormError(res.error);
        setBusy(null);
        return;
      }
      if ("redirectTo" in res) {
        // Full navigation so the proxy and the app start with the new session.
        window.location.assign(res.redirectTo);
        return;
      }
      if ("needsConfirmation" in res) {
        setDone({ kind: "confirm", text: `We sent a confirmation link to ${email.trim()}. Open it on this device to finish creating your account.` });
        setPassword("");
      } else {
        setDone({ kind: "reset", text: res.message });
      }
      setBusy(null);
    } catch {
      setFormError("Something went wrong. Check your connection and try again.");
      setBusy(null);
    }
  }

  const title = !configured
    ? "This build runs on this device only"
    : mode === "signup"
      ? "Create your account"
      : mode === "reset"
        ? "Reset your password"
        : "Sign in";

  const submitLabel =
    mode === "signin"
      ? busy === "form" ? "Signing in…" : "Sign in"
      : mode === "signup"
        ? busy === "form" ? "Creating account…" : "Create account"
        : busy === "form" ? "Sending link…" : "Send reset link";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-8 flex items-center justify-center gap-2.5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-rose to-plum text-base font-black text-peach shadow-lg">D</span>
        <span className="text-2xl font-bold tracking-tight text-ink">Dusk</span>
      </Link>

      <Card className="p-6 sm:p-7">
        <h1 className="text-xl font-bold tracking-tight text-ink">{title}</h1>

        {message && (
          <div role="alert" className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
            <p className="font-semibold text-ink">{message.title}</p>
            <p className="mt-0.5 text-muted">{message.body}</p>
          </div>
        )}

        {configured ? (
          <>
            <p className="mt-2 text-sm text-muted">Your training, food and progress, backed up and synced across your devices.</p>

            {mode !== "reset" && (
              <Segmented<Mode>
                className="mt-5 flex w-full"
                value={mode}
                onChange={switchMode}
                options={[
                  { value: "signin", label: "Sign in" },
                  { value: "signup", label: "Create account" },
                ]}
              />
            )}

            {done ? (
              <div role="status" className="mt-5 flex gap-3 rounded-xl border border-line/70 bg-bg/40 p-3 text-sm">
                <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-peach" aria-hidden />
                <div>
                  <p className="font-semibold text-ink">{done.kind === "confirm" ? "Check your inbox to confirm your email" : "Check your inbox"}</p>
                  <p className="mt-0.5 text-muted">{done.text}</p>
                  <button type="button" onClick={() => switchMode("signin")} className="mt-1 inline-flex min-h-10 items-center font-semibold text-peach hover:underline">
                    Back to sign in
                  </button>
                </div>
              </div>
            ) : (
              <form className="mt-5 space-y-4" onSubmit={(e) => void onSubmit(e)} aria-describedby={formError ? errorId : undefined}>
                {mode === "reset" && (
                  <p className="text-sm text-muted">Enter the email you signed up with and we will send you a link to choose a new password.</p>
                )}
                <div>
                  <Label>
                    <label htmlFor={`${ids}-email`}>Email</label>
                  </Label>
                  <Input
                    id={`${ids}-email`}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={formError ? true : undefined}
                    aria-describedby={formError ? errorId : undefined}
                  />
                </div>

                {mode !== "reset" && (
                  <div>
                    <Label
                      hint={
                        mode === "signin" ? (
                          <button type="button" onClick={() => switchMode("reset")} className="-my-3 inline-flex min-h-10 items-center font-medium text-peach hover:underline">
                            Forgot password?
                          </button>
                        ) : undefined
                      }
                    >
                      <label htmlFor={`${ids}-password`}>Password</label>
                    </Label>
                    <PasswordInput
                      id={`${ids}-password`}
                      value={password}
                      onChange={setPassword}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      minLength={mode === "signup" ? MIN_PASSWORD : undefined}
                      invalid={!!formError}
                      describedBy={[mode === "signup" ? hintId : null, formError ? errorId : null].filter(Boolean).join(" ") || undefined}
                    />
                    {mode === "signup" && (
                      <p id={hintId} className="mt-1.5 text-xs text-muted">
                        At least {MIN_PASSWORD} characters.
                      </p>
                    )}
                  </div>
                )}

                {formError && (
                  <p id={errorId} role="alert" className="text-sm text-bad">
                    {formError}
                  </p>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={busy !== null}>
                  {submitLabel}
                </Button>

                {mode === "reset" && (
                  <button type="button" onClick={() => switchMode("signin")} className="block min-h-10 w-full text-center text-sm font-medium text-muted hover:text-ink">
                    Back to sign in
                  </button>
                )}
              </form>
            )}

            <div className="my-5 flex items-center gap-3 text-xs text-muted" role="separator" aria-label="or">
              <span className="h-px flex-1 bg-line" aria-hidden />
              <span aria-hidden>or</span>
              <span className="h-px flex-1 bg-line" aria-hidden />
            </div>

            <Button size="lg" variant="outline" className="w-full" onClick={() => void signInGoogle()} disabled={busy !== null}>
              <GoogleMark />
              {busy === "google" ? "Opening Google…" : "Continue with Google"}
            </Button>
            {googleError && (
              <p role="alert" className="mt-3 text-sm text-bad">
                {googleError}
              </p>
            )}
            <p className="mt-5 text-xs text-muted">Dusk keeps working offline. Your data stays on your device and syncs when you are online.</p>
          </>
        ) : (
          <>
            <div className="mt-4 flex gap-3 rounded-xl border border-line/70 bg-bg/40 p-3 text-sm text-muted">
              <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-peach" aria-hidden />
              <p>
                Accounts and cloud sync are not set up here, so there is nothing to sign in to. Everything you log is stored in this browser.
                Export a backup now and then from Profile → Data &amp; backup.
              </p>
            </div>
            <Link href="/dashboard" className={buttonClass("primary", "lg", "mt-6 w-full")}>
              Open Dusk
            </Link>
          </>
        )}
      </Card>
    </main>
  );
}
