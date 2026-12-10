"use client";
import * as React from "react";
import Link from "next/link";
import { CloudOff, LogIn, ServerCog, UserRound } from "lucide-react";
import { buttonClass, EmptyState, Skeleton } from "@/components/ui";
import type { SocialError } from "@/lib/social";
import type { SocialGate } from "./hooks";

/** Clear message for anything that stops social features from working. Null when ready. */
export function GateMessage({ gate, what = "People" }: { gate: SocialGate; what?: string }) {
  if (gate === "ready") return null;
  if (gate === "checking") return <Skeleton className="h-28" />;
  if (gate === "not_configured") {
    return (
      <EmptyState
        icon={<ServerCog className="h-6 w-6" />}
        title="Accounts are off on this version"
        body={`${what} needs a Dusk account, and this build runs on this device only.`}
      />
    );
  }
  if (gate === "signed_out") {
    return (
      <EmptyState
        icon={<LogIn className="h-6 w-6" />}
        title="Sign in to use sharing"
        body={`${what} works between Dusk accounts. Your training stays on this device until you sign in.`}
        action={<Link href="/login" className={buttonClass("primary", "md")}>Sign in</Link>}
      />
    );
  }
  return (
    <EmptyState
      icon={<CloudOff className="h-6 w-6" />}
      title="You're offline"
      body={`${what} needs a connection. Your own logging still works offline.`}
    />
  );
}

/** Error card for a failed load, with retry. */
export function ErrorMessage({ error, onRetry }: { error: SocialError; onRetry?: () => void }) {
  const title =
    error.code === "offline" ? "You're offline"
      : error.code === "not_migrated" ? "Sharing isn't switched on yet"
        : error.code === "signed_out" ? "Sign in to use sharing"
          : "Couldn't load";
  const body = error.code === "not_migrated" ? "The server needs a quick update before usernames and sharing work." : error.message;
  return (
    <EmptyState
      icon={<UserRound className="h-6 w-6" />}
      title={title}
      body={body}
      action={onRetry && error.code !== "not_migrated" ? <button type="button" onClick={onRetry} className={buttonClass("secondary", "md")}>Try again</button> : undefined}
    />
  );
}
