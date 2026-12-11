"use client";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, ChevronRight, ClipboardList, Dumbbell, History, Sparkles } from "lucide-react";
import { Card, CardTitle, EmptyState, PageHeader, Skeleton, buttonClass } from "@/components/ui";
import { RecentCardioCard } from "@/features/progress/home-cards";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { formatDateKey, formatDuration } from "@/lib/time";
import type { WorkoutSession } from "@/lib/types";
import type { FatigueReport } from "@/lib/training/fatigue";
import { StrengthHighlightsCard, TrainingWarningsCard, WeeklyConsistencyCard } from "./home-cards";
import { useFatigueReport, usePendingRecommendations, useRotation } from "./hooks";
import { RecommendationCard } from "./recommendation-card";
import { StatusBadge } from "./status-badge";
import { TodayCard } from "./today-card";

export function TrainingOverview() {
  const { program } = useRotation();
  const recs = usePendingRecommendations();
  const recent = useLiveQuery(async () => {
    const all = (await getDb().sessions.toArray()).filter((s) => !s.deletedAt && (s.status === "completed" || s.status === "abandoned"));
    all.sort((a, b) => ((a.startedAt ?? a.createdAt) < (b.startedAt ?? b.createdAt) ? 1 : -1));
    return all.slice(0, 5);
  }, []);
  const fatigue = useFatigueReport();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Training"
        subtitle={program ? program.name : undefined}
        actions={
          <>
            <Link href="/training/program" className={buttonClass("secondary", "md")}><ClipboardList className="h-4 w-4" /> Programme</Link>
            <Link href="/training/history" className={buttonClass("secondary", "md")}><History className="h-4 w-4" /> History</Link>
            <Link href="/training/exercises" className={buttonClass("secondary", "md")}><BookOpen className="h-4 w-4" /> Exercises</Link>
          </>
        }
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
          <TodayCard className="border-line/70 lg:col-start-1 lg:row-start-1" />
          <TrainingWarningsCard className="lg:col-start-2 lg:row-start-1" details={<FatigueDetails report={fatigue} />} />
          <RecentSessions sessions={recent} />
          <RecentCardioCard showGoal={false} />
          <StrengthHighlightsCard />
          <WeeklyConsistencyCard />
          <Card className="lg:col-span-2">
            <CardTitle variant="section" action={recs && recs.length > 0 ? <Link href="/training/program#recommendations" className="text-xs font-semibold text-peach hover:underline">Programme</Link> : undefined}>
              Recommendations
            </CardTitle>
            {recs === undefined ? (
              <Skeleton className="h-24" />
            ) : recs.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted"><Sparkles className="h-4 w-4 shrink-0" /> No pending changes</p>
            ) : (
              <div className="space-y-2.5">{recs.map((r) => <RecommendationCard key={r.id} rec={r} />)}</div>
            )}
          </Card>
      </div>
    </div>
  );
}

function RecentSessions({ sessions }: { sessions: WorkoutSession[] | undefined }) {
  return (
    <Card>
      <CardTitle variant="section" action={<Link href="/training/history" className="text-xs font-semibold text-lavender hover:underline">History</Link>}>Recent sessions</CardTitle>
      {sessions === undefined ? (
        <Skeleton className="h-32" />
      ) : sessions.length === 0 ? (
        <EmptyState title="No sessions yet" />
      ) : (
        <ul className="divide-y divide-line/70 border-t border-line/70">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/training/history/${s.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-white/5">
                                <Dumbbell className="size-5 shrink-0 text-lavender" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-ink">{s.name}</span>
                    <StatusBadge session={s} />
                  </div>
                  <div className="tnum text-xs text-muted">{formatDateKey(s.dateKey)}{s.activeMs > 0 ? ` · ${formatDuration(s.activeMs)}` : ""}</div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function FatigueDetails({ report }: { report: FatigueReport | undefined }) {
  return (
    <details className="mt-3 border-t border-line/70 pt-3">
      <summary className="cursor-pointer rounded text-sm font-semibold text-ink">
        Deload check
        {report && <span className="ml-2 text-xs font-normal text-muted">{report.status === "insufficient" ? "More logs needed" : report.status === "clear" ? "No warning signs" : "Review signals"}</span>}
      </summary>
      <div className="mt-3">
      {!report ? (
        <Skeleton className="h-28" />
      ) : (
        <>
          <p className={cn("text-sm", report.status === "warning" ? "font-semibold text-bad" : report.status === "watch" ? "text-warn" : "text-muted")}>{report.message}</p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="pb-1.5 font-semibold">Sign</th>
                <th className="w-16 pb-1.5 text-center font-semibold">Last wk</th>
                <th className="w-16 pb-1.5 text-center font-semibold">This wk</th>
              </tr>
            </thead>
            <tbody>
              {report.signals.map((s) => (
                <tr key={s.key} className="border-t border-line/50" title={s.detail || undefined}>
                  <td className="py-1.5 pr-2 text-ink">{s.label}</td>
                  {s.weeks.map((w, i) => (
                    <td key={i} className="py-1.5 text-center">
                      <span className={cn("inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold", w === null ? "text-muted/70" : w ? "bg-bad/15 text-bad" : "bg-good/12 text-good")}>
                        {w === null ? "no data" : w ? "yes" : "no"}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Deload at 2 signs for 2 weeks</p>
        </>
      )}
      </div>
    </details>
  );
}
