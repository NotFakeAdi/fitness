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
  spin?: boolean;
  /** Worth showing as text even in the compact (mobile header) variant. */
  loud?: boolean;
}

function viewFor(s: SyncStatus, now: number): View {
  const pending = s.pending === 1 ? "1 change waiting" : `${s.pending} changes waiting`;
  switch (s.state) {
    case "local-only":
      return {
        icon: CloudOff,
        label: "This device only",
        tone: "text-warn",
        loud: true,
        tip: s.configured
          ? "Not backed up. Sign in on Data & backup to sync this device to the cloud."
          : "Not backed up. Your data lives only in this browser. Export a backup or set up sync on Data & backup.",
      };
    case "needs-decision":
      return {
        icon: GitCompareArrows,
        label: "Sync paused · choose",
        tone: "text-warn",
        loud: true,
        tip: "This device and your cloud account both have data. Nothing moves until you choose how to combine them on Data & backup.",
      };
    case "offline":
      return {
        icon: WifiOff,
        label: s.pending ? `Offline · ${s.pending} pending` : "Offline",
        tone: "text-muted",
        loud: s.pending > 0,
        tip: s.pending ? `Offline. ${pending}; they upload when you are back online.` : "Offline. Everything is saved on this device.",
      };
    case "syncing":
      return { icon: RefreshCw, label: "Syncing…", tone: "text-info", spin: true, tip: s.pending ? `Uploading. ${pending}.` : "Checking the cloud for changes." };
    case "conflicts":
      return {
        icon: GitCompareArrows,
        label: s.conflicts === 1 ? "1 conflict" : `${s.conflicts} conflicts`,
        tone: "text-warn",
        loud: true,
        tip: "Some records changed on this device and on another one. Choose which version to keep on Data & backup.",
      };
    case "error":
      return {
        icon: CloudAlert,
        label: "Sync error",
        tone: "text-bad",
        loud: true,
        tip: `${s.lastError ?? "Sync failed"}.${s.pending ? ` ${pending} on this device.` : ""} Retrying automatically.`,
      };
    case "synced":
    default:
      return {
        icon: s.pending ? Cloud : CloudCheck,
        label: s.lastSyncedAt ? `Synced ${relativeTime(s.lastSyncedAt, now)}` : "Synced",
        tone: "text-good",
        tip: s.pending
          ? `${pending}; uploading shortly.`
          : `Backed up to the cloud${s.lastSyncedAt ? `, last synced ${relativeTime(s.lastSyncedAt, now)}` : ""}.`,
      };
  }
}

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
          "flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-ink",
          compact && v.loud && "border border-line/70 bg-surface/60",
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0", v.tone, v.spin && "animate-spin [animation-duration:1.4s]")} />
        <span className={cn("truncate", compact && "max-w-[10rem]", compact && !v.loud && "sr-only", compact && v.loud && v.tone)}>{v.label}</span>
      </Link>
    </Tip>
  );
}
