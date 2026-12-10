"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Dumbbell, Lock, Pause, Trophy } from "lucide-react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Card, CardTitle, Collapse, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useSettings, useToday } from "@/lib/settings";
import { useNow } from "@/lib/sync";
import { formatDateKey } from "@/lib/time";
import { fmtNum, fmtWeight, kgTo } from "@/lib/units";
import type { WeightUnit } from "@/lib/types";
import {
  getFriendOverview, getSharedProfile, scopeSummary, seesLive,
  type FriendOverview, type IncomingShare, type LiveSession, type RecentSession,
} from "@/lib/social";
import { ChartBox, TooltipCard, axisProps, gridProps, cursorProps, shortDate, C } from "@/features/progress/chart-kit";
import { useRemote, useSocialGate, useVisibleInterval } from "./hooks";
import { ErrorMessage, GateMessage } from "./gate-message";
import { fmtDaysAgo, fmtDuration, initialOf } from "./format";

const POLL_MS = 30_000;

function BackLink() {
  return (
    <Link href="/people" className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden /> People
    </Link>
  );
}

// ---------------------------------------------------------------- live

function liveLine(l: LiveSession, activeMs: number): string {
  const parts = [l.status === "paused" ? "Paused" : "Training now", l.name];
  if (l.exerciseName) parts.push(l.exerciseName);
  if (l.setNumber && l.setTotal) parts.push(`set ${l.setNumber} of ${l.setTotal}`);
  parts.push(fmtDuration(activeMs));
  return parts.join(" · ");
}

function LiveCard({ ov, fetchedAt, todayKey }: { ov: FriendOverview; fetchedAt: number; todayKey: string }) {
  const now = useNow(15_000);
  const l = ov.live;
  if (l) {
    const activeMs = l.status === "in_progress" ? l.activeMs + Math.max(0, now - fetchedAt) : l.activeMs;
    return (
      <Card className={cn("border-good/30", l.status === "paused" && "border-warn/30")}>
        <div className="flex items-start gap-3">
          <span className="relative mt-1.5 flex h-3 w-3 shrink-0" aria-hidden>
            {l.status === "in_progress" && <span className="absolute inset-0 animate-ping rounded-full bg-good/60" />}
            <span className={cn("relative h-3 w-3 rounded-full", l.status === "paused" ? "bg-warn" : "bg-good")} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{liveLine(l, activeMs)}</p>
            <p className="mt-0.5 text-xs text-muted">Updates every 30 seconds while this page is open.</p>
          </div>
          {l.status === "paused" && <Pause className="ml-auto h-4 w-4 shrink-0 text-warn" aria-hidden />}
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <p className="text-sm text-muted">
        {ov.lastTrainedDateKey
          ? <>Last trained <span className="font-semibold text-ink">{fmtDaysAgo(ov.lastTrainedDateKey, todayKey)}</span></>
          : ov.scopes.workouts ? "No workouts in the last 12 weeks." : "Not training right now."}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- history

function Consistency({ ov }: { ov: FriendOverview }) {
  const max = Math.max(1, ...ov.weeks.map((w) => w.sessions));
  const avg = ov.weeks.length ? ov.weeks.reduce((a, w) => a + w.sessions, 0) / ov.weeks.length : 0;
  return (
    <Card>
      <CardTitle action={<span className="text-xs text-muted">{fmtNum(avg, 1)} / week</span>}>Consistency</CardTitle>
      <div className="flex h-24 items-end gap-1.5" role="img" aria-label={`Workouts per week, last ${ov.weeks.length} weeks: ${ov.weeks.map((w) => w.sessions).join(", ")}`}>
        {ov.weeks.map((w, i) => (
          <div key={w.weekStart} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] font-semibold text-muted">{w.sessions || ""}</span>
            <div
              className={cn("w-full rounded-md", i === ov.weeks.length - 1 ? "bg-peach" : "bg-peach/45", w.sessions === 0 && "bg-line/50")}
              style={{ height: `${Math.max(6, (w.sessions / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-muted">
        <span>{ov.weeks[0] ? shortDate(ov.weeks[0].weekStart) : ""}</span>
        <span>This week</span>
      </div>
    </Card>
  );
}

function WorkoutItem({ s, unit }: { s: RecentSession; unit: WeightUnit }) {
  const [open, setOpen] = React.useState(false);
  return (
    <li className="rounded-xl border border-line/40 bg-elevated/30">
      <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{s.name}</p>
          <p className="truncate text-xs text-muted">
            {formatDateKey(s.dateKey)} · {fmtDuration(s.durationMs)} · {s.workingSets} sets{s.volumeKg > 0 ? ` · ${fmtWeight(s.volumeKg, unit, 0)}` : ""}
          </p>
          {s.topSets.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-ink/80">
              {s.topSets.map((t) => `${t.name} ${fmtWeight(t.weight, unit)} × ${t.reps}`).join(" · ")}
            </p>
          )}
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <Collapse open={open}>
        <div className="space-y-2 border-t border-line/40 px-3 py-2.5">
          {s.exercises.length === 0 && <p className="text-xs text-muted">No sets recorded.</p>}
          {s.exercises.map((e, i) => (
            <div key={`${e.exerciseId}-${i}`}>
              <p className="text-sm font-medium text-ink">{e.name}</p>
              <p className="text-xs text-muted">
                {e.sets.filter((x) => x.done).map((x, j) => (
                  <span key={j} className={cn("mr-2 inline-block", x.kind === "warmup" && "opacity-60")}>
                    {x.weight !== null && x.weight > 0 ? `${fmtWeight(x.weight, unit)} × ` : ""}{x.reps ?? "–"}{x.kind === "warmup" ? " (wu)" : ""}
                  </span>
                ))}
              </p>
            </div>
          ))}
        </div>
      </Collapse>
    </li>
  );
}

function Prs({ ov, unit }: { ov: FriendOverview; unit: WeightUnit }) {
  if (!ov.prs.length) return null;
  return (
    <Card>
      <CardTitle>Best lifts · 12 weeks</CardTitle>
      <ul className="divide-y divide-line/30">
        {ov.prs.map((p) => (
          <li key={p.exerciseId} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{p.name}</p>
              <p className="text-xs text-muted">{fmtWeight(p.weight, unit)} × {p.reps}{p.dateKey ? ` · ${shortDate(p.dateKey)}` : ""}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-ink">{fmtWeight(p.e1rm, unit, 1)}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted">est. 1RM</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- body & food

function Bodyweight({ data, unit }: { data: { dateKey: string; weightKg: number }[]; unit: WeightUnit }) {
  if (data.length === 0) {
    return <Card><CardTitle>Bodyweight</CardTitle><p className="text-sm text-muted">No weigh-ins in the last 6 months.</p></Card>;
  }
  const points = data.map((d) => ({ dateKey: d.dateKey, w: Number(kgTo(d.weightKg, unit).toFixed(2)) }));
  const last = points[points.length - 1];
  return (
    <Card>
      <CardTitle action={<span className="text-xs text-muted">{fmtNum(last.w, 1)} {unit} · {shortDate(last.dateKey)}</span>}>Bodyweight</CardTitle>
      <ChartBox height={180} label={`Bodyweight, latest ${fmtNum(last.w, 1)} ${unit}`}>
        <LineChart data={points} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="dateKey" tickFormatter={shortDate} minTickGap={28} {...axisProps} />
          <YAxis domain={["dataMin - 1", "dataMax + 1"]} tickFormatter={(v: number) => fmtNum(v, 0)} width={44} {...axisProps} />
          <Tooltip
            cursor={cursorProps}
            content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload as { dateKey: string; w: number } | undefined;
              return p ? <TooltipCard title={shortDate(p.dateKey)} rows={[{ label: "Weight", value: `${fmtNum(p.w, 1)} ${unit}`, color: C.c1 }]} /> : null;
            }}
          />
          <Line type="monotone" dataKey="w" stroke={C.c1} strokeWidth={2} dot={points.length < 20} isAnimationActive={false} />
        </LineChart>
      </ChartBox>
    </Card>
  );
}

function Nutrition({ ov }: { ov: FriendOverview }) {
  const days = ov.nutrition ?? [];
  const max = Math.max(1, ...days.map((d) => d.calories ?? 0));
  const logged = days.filter((d) => d.entries > 0);
  const avg = logged.length ? logged.reduce((a, d) => a + (d.calories ?? 0), 0) / logged.length : null;
  return (
    <Card>
      <CardTitle action={avg !== null ? <span className="text-xs text-muted">avg {fmtNum(avg, 0)} kcal</span> : undefined}>Food · 7 days</CardTitle>
      {logged.length === 0 ? (
        <p className="text-sm text-muted">Nothing logged this week.</p>
      ) : (
        <ul className="space-y-1.5">
          {days.map((d) => (
            <li key={d.dateKey} className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-2 text-xs">
              <span className="text-muted">{formatDateKey(d.dateKey, { weekday: "short", day: "numeric" })}</span>
              <div className="h-2 overflow-hidden rounded-full bg-bg/70">
                <div className="h-full rounded-full bg-peach/70" style={{ width: `${((d.calories ?? 0) / max) * 100}%` }} />
              </div>
              <span className="w-28 text-right tabular-nums text-ink">
                {d.entries ? `${fmtNum(d.calories, 0)} kcal · ${fmtNum(d.protein, 0)} g P` : <span className="text-muted">–</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- page

function Header({ p }: { p: IncomingShare }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-peach/15 text-2xl font-bold text-peach">
        {initialOf(p.displayName ?? p.username)}
      </div>
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight text-ink">{p.displayName ?? `@${p.username}`}</h1>
        <p className="truncate text-sm text-muted">@{p.username} · <span className="text-xs">{scopeSummary(p.scopes)}</span></p>
      </div>
    </div>
  );
}

function Overview({ person }: { person: IncomingShare }) {
  const todayKey = useToday();
  const unit: WeightUnit = useSettings()?.weightUnit ?? "kg";
  const key = `ov:${person.id}:${person.scopes.workouts}${person.scopes.live}${person.scopes.body}${person.scopes.nutrition}:${todayKey}`;
  const ov = useRemote(key, async () => {
    const at = Date.now();
    return { at, ov: await getFriendOverview(person.id, { scopes: person.scopes, todayKey, now: at }) };
  });
  useVisibleInterval(ov.reload, POLL_MS, seesLive(person.scopes));

  if (ov.initialLoading) return <div className="space-y-4"><Skeleton className="h-20" /><Skeleton className="h-40" /><Skeleton className="h-56" /></div>;
  if (ov.error && !ov.data) return <ErrorMessage error={ov.error} onRetry={ov.reload} />;
  if (!ov.data) return null;
  const { ov: o, at } = ov.data;

  return (
    <div className="space-y-4">
      {seesLive(o.scopes) && <LiveCard ov={o} fetchedAt={at} todayKey={todayKey} />}
      {o.scopes.workouts && (
        <>
          <Consistency ov={o} />
          <Card>
            <CardTitle>Recent workouts</CardTitle>
            {o.recent.length === 0 ? (
              <EmptyState icon={<Dumbbell className="h-6 w-6" />} title="No workouts yet" body="Finished workouts from the last 12 weeks show up here." />
            ) : (
              <ul className="space-y-2">{o.recent.map((s) => <WorkoutItem key={s.id} s={s} unit={unit} />)}</ul>
            )}
          </Card>
          <Prs ov={o} unit={unit} />
        </>
      )}
      {o.bodyweight && <Bodyweight data={o.bodyweight} unit={unit} />}
      {o.nutrition && <Nutrition ov={o} />}
      {!o.scopes.workouts && !o.scopes.body && !o.scopes.nutrition && !o.live && (
        <p className="flex items-center gap-2 text-xs text-muted"><Trophy className="h-3.5 w-3.5" aria-hidden />They share only when they&apos;re training live.</p>
      )}
    </div>
  );
}

/** /people/[username]: one friend's shared training. */
export function FriendProfile({ username }: { username: string }) {
  const { gate, userId } = useSocialGate();
  const person = useRemote(gate === "ready" && userId ? `person:${userId}:${username}` : null, () => getSharedProfile(username));

  let body: React.ReactNode;
  if (gate !== "ready") body = <GateMessage gate={gate} />;
  else if (person.initialLoading) body = <div className="space-y-4"><Skeleton className="h-14 w-60" /><Skeleton className="h-20" /></div>;
  else if (person.error && !person.data) body = <ErrorMessage error={person.error} onRetry={person.reload} />;
  else if (!person.data) {
    body = (
      <EmptyState
        icon={<Lock className="h-6 w-6" />}
        title={`@${username} isn't sharing with you`}
        body="You can only see people who have shared their training with your username."
      />
    );
  } else {
    body = (
      <>
        <Header p={person.data} />
        <Overview person={person.data} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <BackLink />
      {body}
      {person.data && <div className="mt-6 flex justify-center"><Badge>Read-only · shared by @{person.data.username}</Badge></div>}
    </div>
  );
}
