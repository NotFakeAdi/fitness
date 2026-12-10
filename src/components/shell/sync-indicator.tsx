"use client";
import * as React from "react";
import Link from "next/link";
import { Cloud, CloudAlert, CloudCheck, CloudOff, GitCompareArrows, RefreshCw, WifiOff } from "lucide-react";
import { Tip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { relativeTime, startSync, useNow, useSyncStatus, type SyncStatus } from "@/lib/sync";

interface View {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  tip: string;
  tone: string;
  /** Dot colour for the compact (icon-only) variant when the state needs attention. */
  dot?: string;
  spin?: boolean;
}

function viewFor(s: SyncStatus, now: number): View {
  const pending = s.pending === 1 ? "1 change waiting" : `${s.pending} changes waiting`;
  switch (s.state) {
    case "local-only":
      return {
        icon: CloudOff,
        label: "This device only",
        tone: "text-warn",
        dot: "bg-warn",
        tip: s.configured ? "Not backed up. Sign in to sync." : "Not backed up. Data stays in this browser.",
      };
    case "needs-decision":
      return { icon: GitCompareArrows, label: "Sync paused · choose", tone: "text-warn", dot: "bg-warn", tip: "Choose how to combine this device with your account." };
    case "offline":
      return {
        icon: WifiOff,
        label: s.pending ? `Offline · ${s.pending} pending` : "Offline",
        tone: "text-muted",
        dot: s.pending ? "bg-muted" : undefined,
        tip: s.pending ? `Offline. ${pending}.` : "Offline. Saved on this device.",
      };
    case "syncing":
      return { icon: RefreshCw, label: "Syncing…", tone: "text-info", spin: true, tip: s.pending ? `Uploading. ${pending}.` : "Checking for changes." };
    case "conflicts":
      return {
        icon: GitCompareArrows,
        label: s.conflicts === 1 ? "1 conflict" : `${s.conflicts} conflicts`,
        tone: "text-warn",
        dot: "bg-warn",
        tip: "Choose which version to keep.",
      };
    case "error":
      return {
        icon: CloudAlert,
        label: "Sync error",
        tone: "text-bad",
        dot: "bg-bad",
        tip: `${s.lastError ?? "Sync failed"}.${s.pending ? ` ${pending}.` : ""} Retrying.`,
      };
    case "synced":
    default:
      return {
        icon: s.pending ? Cloud : CloudCheck,
        label: s.lastSyncedAt ? `Synced ${relativeTime(s.lastSyncedAt, now)}` : "Synced",
        tone: "text-good",
        tip: s.pending ? `${pending}.` : `Synced${s.lastSyncedAt ? ` ${relativeTime(s.lastSyncedAt, now)}` : ""}.`,
      };
  }
}

/** Sync status. `compact` (mobile top bar) is icon-only with a dot when something needs attention. */
export function SyncIndicator({ compact }: { compact?: boolean }) {
  const status = useSyncStatus();
  const now = useNow(30_000);
  React.useEffect(() => startSync(), []);
  const v = viewFor(status, now);
  const Icon = v.icon;

  return (
    <Tip content={v.tip}>
      <Link
        href={status.state === "needs-decision" ? "/profile/data#first-sync" : "/profile/data"}
        aria-label={`Sync status: ${v.label}. Open Data & backup.`}
        className={cn(
          "flex min-h-10 min-w-0 items-center gap-2 rounded-xl text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-ink",
          compact ? "relative min-w-10 justify-center" : "px-2 py-1.5",
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0", compact && !v.dot ? "text-muted" : v.tone, v.spin && "animate-spin [animation-duration:1.4s]")} />
        {compact && v.dot && <span aria-hidden className={cn("absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-bg", v.dot)} />}
        <span className={cn("truncate", compact && "sr-only")}>{v.label}</span>
      </Link>
    </Tip>
  );
}
