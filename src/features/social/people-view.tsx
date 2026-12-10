"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { getLiveStatuses, listSharedWithMe, scopeSummary, type IncomingShare, type LiveBadge } from "@/lib/social";
import { useRemote, useSocialGate, useVisibleInterval } from "./hooks";
import { ErrorMessage, GateMessage } from "./gate-message";
import { fmtDuration, initialOf } from "./format";

const POLL_MS = 30_000;

function PersonCard({ p, live }: { p: IncomingShare; live: LiveBadge | undefined }) {
  const name = p.displayName ?? `@${p.username}`;
  return (
    <Link href={`/people/${encodeURIComponent(p.username)}`} className="block focus-visible:outline-none">
      <Card interactive className="flex items-center gap-3 p-3 sm:p-4">
        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach/15 text-lg font-bold text-peach">
          {initialOf(p.displayName ?? p.username)}
          {live && !live.paused && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-surface bg-good" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-ink">{name}</p>
            {live && <Badge tone={live.paused ? "warn" : "good"}>{live.paused ? "Paused" : "Training now"}</Badge>}
          </div>
          <p className="truncate text-xs text-muted">
            @{p.username}
            {live ? ` · ${live.sessionName} · ${fmtDuration(live.activeMs)}` : ` · ${scopeSummary(p.scopes)}`}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </Card>
    </Link>
  );
}

/**
 * People who share their training with me. `sharingHref` (optional) links to
 * wherever the app mounts <SharingSettings />.
 */
export function PeopleView({ sharingHref }: { sharingHref?: string }) {
  const { gate, userId } = useSocialGate();
  const people = useRemote<IncomingShare[]>(gate === "ready" && userId ? `people:${userId}` : null, listSharedWithMe);
  const ids = (people.data ?? []).filter((p) => p.scopes.live || p.scopes.workouts).map((p) => p.id);
  const idsKey = ids.join(",");
  const live = useRemote<Map<string, LiveBadge>>(gate === "ready" && idsKey ? `live:${idsKey}` : null, () => getLiveStatuses(idsKey.split(",")));

  // Only the "Training now" badges refresh; the list itself loads once per visit.
  useVisibleInterval(live.reload, POLL_MS, gate === "ready" && !!idsKey);

  const list = people.data ?? [];
  const sorted = [...list].sort((a, b) => Number(live.data?.has(b.id) ?? false) - Number(live.data?.has(a.id) ?? false));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="People"
        subtitle="Shared with you"
        actions={sharingHref ? <Link href={sharingHref} className="text-sm font-semibold text-peach hover:underline">Who sees you</Link> : undefined}
      />
      {gate !== "ready" ? (
        <GateMessage gate={gate} />
      ) : people.initialLoading ? (
        <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      ) : people.error && !people.data ? (
        <ErrorMessage error={people.error} onRetry={people.reload} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No one shares with you yet"
          body="When a friend shares their training with your username, they show up here. Sharing is always their choice, and they pick what you see."
        />
      ) : (
        <ul className="space-y-3">
          {sorted.map((p) => (
            <li key={p.id}><PersonCard p={p} live={live.data?.get(p.id)} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}
