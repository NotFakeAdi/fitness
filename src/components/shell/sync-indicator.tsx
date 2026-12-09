"use client";
// Placeholder: the sync module replaces this with the real status (lib/sync).
import { CloudOff } from "lucide-react";
import Link from "next/link";

export function SyncIndicator({ compact }: { compact?: boolean }) {
  return (
    <Link href="/profile/data" className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs text-muted hover:text-ink">
      <CloudOff className="h-4 w-4 text-warn" />
      {!compact && <span>This device only</span>}
    </Link>
  );
}
