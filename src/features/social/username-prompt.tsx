"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { useSignedInUser } from "@/features/feedback/use-signed-in-user";
import { useMyProfile } from "./hooks";
import { UsernameClaimSheet } from "./username-claim";

const SESSION_KEY = "dusk.usernamePrompt.shown";

function shownThisSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

/** profiles.onboarded for the signed-in user (null = unknown / not signed in). */
function useOnboarded(): boolean | null {
  const user = useSignedInUser();
  const [state, setState] = React.useState<{ userId: string; onboarded: boolean } | null>(null);
  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    void user.supabase
      .from("profiles")
      .select("onboarded")
      .eq("id", user.userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive && !error && data) setState({ userId: user.userId, onboarded: data.onboarded === true });
      });
    return () => {
      alive = false;
    };
  }, [user]);
  return user && state?.userId === user.userId ? state.onboarded : null;
}

/**
 * Asks signed-in, onboarded users without a username to pick one. Shown at most
 * once per browser session (dismissible), never during workout focus mode, and
 * never in local-only mode.
 */
export function UsernamePrompt() {
  const pathname = usePathname();
  const { gate, profile } = useMyProfile();
  const onboarded = useOnboarded();
  const [seen, setSeen] = React.useState(shownThisSession);
  const focusMode = pathname.startsWith("/training/workout");
  const eligible = gate === "ready" && !!profile && !profile.username && onboarded === true && !focusMode;
  const open = eligible && !seen;

  React.useEffect(() => {
    if (!open) return;
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage blocked: the prompt may show again on the next load, which is fine.
    }
  }, [open]);

  return (
    <UsernameClaimSheet
      open={open}
      onOpenChange={(v) => {
        if (!v) setSeen(true);
      }}
      onClaimed={() => setSeen(true)}
    />
  );
}
