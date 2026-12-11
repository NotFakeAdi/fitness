"use client";
import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, Check, CheckCircle2, Info, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { Card, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { addDays, formatDateKey, weekStart } from "@/lib/time";
import { e1rm, fmtNum, kgTo } from "@/lib/units";
import { exerciseHistory, exerciseLoadType } from "@/lib/training/ops";
import { topSetOf } from "@/lib/training/progression";
import { exName, fmtLoad, useActiveProgram, useExerciseMap, useFatigueReport, useRotation, useSessions, useTodayKey, useUnit } from "./hooks";
import { TodayCard } from "./today-card";

/** Today's programme session (start / resume / done). */
export function TodayWorkoutCard({ className }: { className?: string }) {
  return <TodayCard className={className} compact />;
}

// ------------------------------------------------------------------ weekly consistency

/** Current-week training rhythm, using completed lifting sessions and the user's local dates. */
export function WeeklyConsistencyCard({ className }: { className?: string }) {
  const program = useActiveProgram();
  const sessions = useSessions();
  const today = useTodayKey();
  const firstDay = weekStart(today);
  const completedSetSessions = useLiveQuery(async () => {
    const sets = await getDb().sets.toArray();
    return new Set(sets.filter((set) => !set.deletedAt && set.completedAt && set.kind !== "warmup").map((set) => set.sessionId));
  }, []);
  if (!sessions || program === undefined || !completedSetSessions) return <Skeleton className={cn("h-40", className)} />;

  const restDayIds = new Set((program?.days ?? []).filter((day) => day.kind === "rest").map((day) => day.id));
  const lifts = sessions.filter((session) => session.status === "completed"
    && session.dateKey >= firstDay && session.dateKey <= today
    && !(session.programDayId && restDayIds.has(session.programDayId))
    && completedSetSessions.has(session.id));
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(firstDay, index);
    return { date, count: lifts.filter((session) => session.dateKey === date).length };
  });

  return (
    <Card className={className}>
      <CardTitle variant="section" action={<Link href="/training/history" className="text-xs font-semibold text-lavender hover:text-ink">History</Link>}>Lifting</CardTitle>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="tnum text-3xl font-bold tracking-tight">{lifts.length}</span>
        <span className="text-xs text-muted">{lifts.length === 1 ? "session" : "sessions"} this week</span>
      </div>
      <ul className="mt-3 grid grid-cols-7 gap-1 border-t border-line/70 pt-3">
        {days.map(({ date, count }) => (
          <li key={date} className="flex flex-col items-center gap-1" aria-label={`${formatDateKey(date, { weekday: "long" })}, ${date > today ? "upcoming" : `${count} lifting sessions`}`} aria-current={date === today ? "date" : undefined}>
            <span aria-hidden="true" className={cn("grid size-5 place-items-center rounded-md", count ? "bg-plum text-peach" : date > today ? "border border-line/70" : "bg-elevated")}>
              {count > 0 && <Check className="size-3.5" />}
            </span>
            <span aria-hidden="true" className={cn("text-[10px]", date === today ? "font-semibold text-ink" : "text-muted")}>
              {formatDateKey(date, { weekday: "short" })}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ------------------------------------------------------------------ strength highlights

function Spark({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 72, h = 24;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--peach)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Recent PRs and the top-set trend of the main lifts (real data only). */
export function StrengthHighlightsCard({ className }: { className?: string }) {
  const program = useActiveProgram();
  const exMap = useExerciseMap();
  const unit = useUnit();
  const data = useLiveQuery(async () => {
    if (!program) return null;
    const mains = [...new Set(program.days.flatMap((d) => d.exercises.filter((e) => e.role === "main").map((e) => e.exerciseId)))];
    const trends = await Promise.all(
      mains.map(async (id) => {
        const hist = (await exerciseHistory(id)).filter((p) => topSetOf(p));
        const tops = hist.map((p) => ({ dateKey: p.dateKey, ...topSetOf(p)! })).reverse();
        return { id, tops };
      }),
    );
    const prSets = (await getDb().sets.toArray()).filter((s) => !s.deletedAt && s.isPr && s.completedAt);
    const sessions = await getDb().sessions.bulkGet([...new Set(prSets.map((s) => s.sessionId))]);
    const ok = new Map(sessions.filter((s) => s && !s.deletedAt).map((s) => [s!.id, s!]));
    const prs = prSets.filter((s) => ok.has(s.sessionId)).sort((a, b) => (a.completedAt! < b.completedAt! ? 1 : -1)).slice(0, 4)
      .map((s) => ({ ...s, dateKey: ok.get(s.sessionId)!.dateKey }));
    return { trends, prs };
  }, [program]);

  if (data === undefined || program === undefined) return <Skeleton className={cn("h-56", className)} />;
  const trends = data?.trends.filter((t) => t.tops.length > 0) ?? [];
  const prs = data?.prs ?? [];

  return (
    <Card className={className}>
      <CardTitle variant="section" action={<Link href="/training/history" className="text-xs font-semibold text-lavender hover:underline">All sessions</Link>}>{trends.length || prs.length === 0 ? "Strength" : "Recent PRs"}</CardTitle>
      {trends.length === 0 && prs.length === 0 ? (
        <EmptyState icon={<Trophy className="h-7 w-7" />} title="No lifts yet" />
      ) : (
        <div className="space-y-4">
          {trends.length > 0 && (
            <ul className="divide-y divide-line/50">
              {trends.map((t) => {
                const last = t.tops[t.tops.length - 1];
                const firstT = t.tops[0];
                const lt = exerciseLoadType(exMap.get(t.id), t.id);
                const diff = last.weight! - firstT.weight!;
                const est = last.weight && last.reps ? e1rm(last.weight, last.reps) : null;
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">{exName(exMap, t.id)}</div>
                      <div className="tnum text-xs text-muted">
                        {fmtLoad(last.weight, unit, lt)} × {last.reps}{last.rir !== null ? ` @ ${last.rir}` : ""}
                        {est !== null && lt === "weight" ? ` · e1RM ${fmtNum(kgTo(est, unit), 1)}` : ""}
                      </div>
                    </div>
                    <Spark values={t.tops.map((x) => x.weight!)} />
                    {t.tops.length > 1 && (
                      <span className={cn("tnum flex w-16 items-center justify-end gap-0.5 text-xs font-semibold", diff > 0 ? "text-good" : diff < 0 ? "text-warn" : "text-muted")}>
                        {diff > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : diff < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : null}
                        {diff > 0 ? "+" : ""}{fmtNum(kgTo(diff, unit), 1)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {prs.length > 0 && (
            <div>
              {trends.length > 0 && <h4 className="mb-1.5 text-xs font-semibold text-muted">Recent PRs</h4>}
              <ul className="divide-y divide-line/70 border-t border-line/70">
                {prs.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                    <Trophy className="h-3.5 w-3.5 shrink-0 text-peach" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-ink">{exName(exMap, s.exerciseId)}</span>
                    <span className="tnum text-muted">{fmtLoad(s.weight, unit, exerciseLoadType(exMap.get(s.exerciseId), s.exerciseId))} × {s.reps}</span>
                    <span className="tnum w-14 text-right text-xs text-muted">{formatDateKey(s.dateKey, { day: "numeric", month: "short" })}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ warnings

/** Upcoming deload, calibration note and the early-deload check. */
export function TrainingWarningsCard({ className, details }: { className?: string; details?: React.ReactNode }) {
  const { program, rotation } = useRotation();
  const report = useFatigueReport();
  if (program === undefined || (program && !rotation)) return <Skeleton className={cn("h-32", className)} />;

  const items: { tone: "warn" | "info" | "bad" | "good"; title: string; body: string }[] = [];
  if (program && rotation?.week) {
    if (rotation.isCalibration) items.push({ tone: "info", title: `Week ${rotation.week}: calibration`, body: "Stop every set at about 3 reps in reserve. Main lifts do one back-off set. These sessions set your working weights." });
    if (rotation.isDeload) items.push({ tone: "warn", title: "Deload week", body: "Top sets ~90% of last week at the bottom of the range, 3–4 RIR, one back-off. Accessories: half the sets." });
    else if (rotation.week === program.deloadWeek - 1) items.push({ tone: "info", title: "Deload next week", body: `Week ${program.deloadWeek} is the planned deload.` });
  }
  if (report?.status === "warning") items.push({ tone: "bad", title: "Early-deload warning", body: `${report.message} ${report.signals.filter((s) => report.persistent.includes(s.key)).map((s) => s.label).join(", ")}.` });
  else if (report?.status === "watch") items.push({ tone: "warn", title: "Watch fatigue", body: report.message });

  return (
    <Card className={className}>
      <CardTitle variant="section">Training notes</CardTitle>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted"><CheckCircle2 className="h-4 w-4 text-good" /> Nothing to flag.</p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((it) => (
            <li key={it.title} className={cn("flex items-start gap-3 rounded-xl border p-3", it.tone === "bad" ? "border-bad/40 bg-bad/10" : it.tone === "warn" ? "border-warn/35 bg-warn/10" : "border-info/30 bg-info/10")}>
              {it.tone === "info" ? <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" /> : <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", it.tone === "bad" ? "text-bad" : "text-warn")} />}
              <div>
                <div className="text-sm font-semibold text-ink">{it.title}</div>
                <p className="text-sm text-muted">{it.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!details && report && (report.status === "insufficient" || report.status === "clear") && (
        <p className="mt-3 text-xs text-muted">Early-deload check: {report.status === "insufficient" ? "not enough data yet." : "no warning signs."}</p>
      )}
      {details}
    </Card>
  );
}
