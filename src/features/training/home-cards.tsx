"use client";
import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, CalendarCheck, CheckCircle2, Info, TrendingDown, TrendingUp, Trophy } from "lucide-react";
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

/** Lifting sessions completed this week vs scheduled lifting days, plus up to 8 weeks of bars. */
export function WeeklyConsistencyCard({ className }: { className?: string }) {
  const program = useActiveProgram();
  const sessions = useSessions();
  const today = useTodayKey();
  const setCounts = useLiveQuery(async () => {
    const sets = (await getDb().sets.toArray()).filter((s) => !s.deletedAt && s.completedAt);
    const m = new Map<string, number>();
    for (const s of sets) m.set(s.sessionId, (m.get(s.sessionId) ?? 0) + 1);
    return m;
  }, []);
  if (!sessions || program === undefined || !setCounts) return <Skeleton className={cn("h-44", className)} />;

  const restDayIds = new Set((program?.days ?? []).filter((d) => d.kind === "rest").map((d) => d.id));
  const scheduled = (program?.days ?? []).filter((d) => d.kind === "lift").length;
  // A lifting session = completed, not the rest day, with at least one completed set.
  const lifts = sessions.filter((s) => s.status === "completed" && !(s.programDayId && restDayIds.has(s.programDayId)) && (setCounts.get(s.id) ?? 0) > 0);
  const thisWeek = weekStart(today);
  const count = (ws: string) => lifts.filter((s) => s.dateKey >= ws && s.dateKey <= addDays(ws, 6)).length;

  if (lifts.length === 0) {
    return (
      <Card className={className}>
        <CardTitle>Consistency</CardTitle>
        <EmptyState icon={<CalendarCheck className="h-7 w-7" />} title="No workouts logged yet" body="Your weekly bars appear after the first completed session." />
      </Card>
    );
  }
  const first = lifts.reduce((m, s) => (s.dateKey < m ? s.dateKey : m), lifts[0].dateKey);
  const startWeek = weekStart(program && program.startDate < first ? program.startDate : first);
  const weeks: string[] = [];
  for (let w = thisWeek; w >= startWeek && weeks.length < 8; w = addDays(w, -7)) weeks.unshift(w);
  const max = Math.max(scheduled || 1, ...weeks.map(count));
  const now = count(thisWeek);

  return (
    <Card className={className}>
      <CardTitle action={<Link href="/training/history" className="text-xs font-semibold text-peach hover:underline">History</Link>}>Consistency</CardTitle>
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="tnum text-3xl font-bold">
            {now}
            {scheduled > 0 && <span className="text-lg text-muted"> / {scheduled}</span>}
          </div>
          <div className="text-xs text-muted">lifting sessions this week</div>
        </div>
        <div className="flex h-16 items-end gap-1.5" role="img" aria-label={`Sessions per week: ${weeks.map((w) => `${formatDateKey(w, { day: "numeric", month: "short" })} ${count(w)}`).join(", ")}`}>
          {weeks.map((w) => {
            const c = count(w);
            return (
              <div key={w} className="flex flex-col items-center gap-1">
                <div className="flex h-12 w-4 items-end overflow-hidden rounded-md bg-bg/60">
                  <div className={cn("w-full rounded-md", w === thisWeek ? "bg-peach" : "bg-rose")} style={{ height: `${(c / max) * 100}%` }} />
                </div>
                <span className="tnum text-[9px] text-muted">{c}</span>
              </div>
            );
          })}
        </div>
      </div>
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
      <CardTitle action={<Link href="/training/history" className="text-xs font-semibold text-peach hover:underline">All sessions</Link>}>Strength</CardTitle>
      {trends.length === 0 && prs.length === 0 ? (
        <EmptyState icon={<Trophy className="h-7 w-7" />} title="No lifts logged yet" body="Top-set trends and PRs for your main lifts show up here after you train." />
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
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Recent PRs</div>
              <ul className="space-y-1.5">
                {prs.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-sm">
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
export function TrainingWarningsCard({ className }: { className?: string }) {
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
      <CardTitle>Training notes</CardTitle>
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
      {report && (report.status === "insufficient" || report.status === "clear") && (
        <p className="mt-3 text-xs text-muted">Early-deload check: {report.status === "insufficient" ? "not enough data yet." : "no warning signs."}</p>
      )}
    </Card>
  );
}
