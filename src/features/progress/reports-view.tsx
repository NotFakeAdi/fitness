"use client";
import * as React from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Dumbbell, Info, Printer,
} from "lucide-react";
import { Badge, Button, Card, CardTitle, PageHeader, ProgressBar, Segmented, Skeleton } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import type { WorkoutStatus } from "@/lib/types";
import { sumNutrients } from "@/lib/food/totals";
import { addMonths, monthRange, weekRange, type DateRange } from "@/lib/progress/range";
import { CHECKIN_METRICS } from "@/lib/progress/recovery";
import { buildReport, type Observation, type Report } from "@/lib/progress/report";
import { useBodyweights, useCardio, useChartAnimation, useCheckins, useExercises, useFoodEntries, useSessions, useSets } from "./data";
import { C, ChartBox, TooltipCard, axisProps, barCursor, gridProps, shortDate, tooltipFrom } from "./chart-kit";
import { CARDIO_LABEL } from "./sheets";
import { fmtKg, fmtMinutes, fmtNum, kgTo, prettySlug, signed } from "./format";
import { fmtRange } from "./range-bar";
import { NoData } from "./bits";

type Kind = "week" | "month";

const STATUS_TONE: Record<WorkoutStatus, "good" | "warn" | "bad" | "info" | "neutral"> = {
  completed: "good", abandoned: "bad", interrupted: "warn", in_progress: "info", paused: "info", scheduled: "neutral",
};

export function ReportsView() {
  const today = useToday();
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const [kind, setKind] = React.useState<Kind>("week");
  const [anchor, setAnchor] = React.useState<string | null>(null);
  const a = anchor ?? today;
  const range: DateRange = kind === "week" ? weekRange(a) : monthRange(a);
  const isNow = today >= range.start && today <= range.end;
  const step = (n: number) => setAnchor(kind === "week" ? addDays(range.start, 7 * n) : addMonths(range.start, n));

  const sessions = useSessions();
  const sets = useSets();
  const exercises = useExercises();
  const bodyweights = useBodyweights();
  const cardio = useCardio();
  const checkins = useCheckins();
  const food = useFoodEntries(range);

  const report = React.useMemo<Report | null>(() => {
    if (!sessions || !sets || !exercises || !bodyweights || !cardio || !checkins || !food || !s) return null;
    return buildReport({
      range, today, sessions, sets, exercises, bodyweights, foodEntries: food, cardio, checkins,
      sumNutrients, targets: s.nutritionTargets, phase: s.goals.phase, weightUnit: s.weightUnit,
      lossGuidePct: s.goals.weeklyRatePct !== null && s.goals.weeklyRatePct < 0 ? Math.abs(s.goals.weeklyRatePct) : 1,
    });
  }, [range.start, range.end, today, sessions, sets, exercises, bodyweights, cardio, checkins, food, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = kind === "week" ? `Week of ${formatDateKey(range.start, { day: "numeric", month: "long", year: "numeric" })}` : formatDateKey(range.start, { month: "long", year: "numeric" });

  return (
    <div className="print:text-black">
      <style>{`@media print { aside, nav, header[data-shell], [data-shell-bar] { display: none !important; } body { background: #fff !important; } .app-backdrop { background: #fff !important; } }`}</style>
      <PageHeader
        title="Reports"
        subtitle={`${title} · ${fmtRange(range)}`}
        actions={<Button variant="secondary" onClick={() => window.print()} className="print:hidden"><Printer className="h-4 w-4" /> Print</Button>}
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Segmented value={kind} onChange={(k) => { setKind(k); setAnchor(null); }} options={[{ value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]} />
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" aria-label={`Previous ${kind}`} onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" onClick={() => setAnchor(null)} disabled={isNow}>{kind === "week" ? "This week" : "This month"}</Button>
          <Button variant="outline" size="icon" aria-label={`Next ${kind}`} onClick={() => step(1)} disabled={range.end >= today}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {!report ? (
        <div className="grid gap-5 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48" />)}</div>
      ) : range.start > today ? (
        <NoData>This period hasn&apos;t started yet.</NoData>
      ) : (
        <ReportBody r={report} unit={unit} kind={kind} names={(id) => exercises?.get(id)?.name ?? prettySlug(id)} />
      )}
    </div>
  );
}

function ObsIcon({ o }: { o: Observation }) {
  if (o.tone === "good") return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-good" />;
  if (o.tone === "warn") return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />;
  return <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />;
}

function ReportBody({ r, unit, kind, names }: { r: Report; unit: "kg" | "lb"; kind: Kind; names: (id: string) => string }) {
  const animate = useChartAnimation();
  const word = kind === "week" ? "this week" : "this month";
  const t = r.training;
  const bw = r.bodyweight;
  const n = r.nutrition;

  return (
    <div className="space-y-5">
      {r.isCurrent && <p className="text-xs text-muted">In progress: {r.daysElapsed} of {r.daysInPeriod} days so far. Planned counts and logging completeness use days so far.</p>}

      <Card className="print:break-inside-avoid">
        <CardTitle>Observations</CardTitle>
        {r.observations.length === 0 ? (
          <p className="text-sm text-muted">Not enough data {word} for any observations.</p>
        ) : (
          <ul className="space-y-2">
            {r.observations.map((o, i) => (
              <li key={i} className="flex gap-2 text-sm text-ink"><ObsIcon o={o} /><span>{o.text}</span></li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-muted">Generated by fixed rules from your logged data — nothing estimated or invented.</p>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="print:break-inside-avoid">
          <CardTitle action={<Link href="/training/history" className="text-xs text-peach hover:underline print:hidden">History</Link>}>Training</CardTitle>
          {t.sessions.length === 0 ? <NoData>No workouts {word}.</NoData> : null}
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-sm text-muted">Lifting days vs planned (6/week)</span>
            <span className="tnum text-lg font-bold text-ink">{t.liftingDays} / {r.isCurrent ? t.plannedSoFar : t.plannedFull}</span>
          </div>
          <ProgressBar className="mt-2" value={t.liftingDays} max={Math.max(1, r.isCurrent ? t.plannedSoFar : t.plannedFull)} tone={t.consistencyPct !== null && t.consistencyPct >= 85 ? "good" : "accent"} />
          <p className="mt-1.5 text-xs text-muted">
            Consistency {t.consistencyPct !== null ? `${fmtNum(t.consistencyPct, 0)}%` : "–"}
            {r.isCurrent && ` · ${t.plannedFull} planned for the full ${kind}`}
            {t.abandoned > 0 && ` · ${t.abandoned} abandoned`}
            {t.interrupted > 0 && ` · ${t.interrupted} interrupted`}
          </p>
          {t.sessions.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {t.sessions.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-ink"><Dumbbell className="mr-1.5 inline h-3.5 w-3.5 text-muted" />{x.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted">{formatDateKey(x.dateKey, { weekday: "short", day: "numeric" })}<Badge tone={STATUS_TONE[x.status]}>{x.status.replace("_", " ")}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="print:break-inside-avoid">
          <CardTitle>Main lifts · top-set e1RM</CardTitle>
          {r.strength.changes.length === 0 ? (
            <NoData>No main-lift sessions {word}.</NoData>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr><th className="pb-1.5 text-left font-medium">Lift</th><th className="pb-1.5 text-right font-medium">First → last</th><th className="pb-1.5 text-right font-medium">Change</th></tr>
              </thead>
              <tbody>
                {r.strength.changes.map((c) => (
                  <tr key={c.exerciseId} className="border-t border-line/50">
                    <td className="py-1.5 pr-2"><Link href={`/training/exercises/${c.exerciseId}`} className="inline-flex items-center text-ink hover:text-peach pointer-coarse:min-h-10">{names(c.exerciseId)}</Link></td>
                    <td className="tnum py-1.5 text-right text-muted">{c.sessions >= 2 ? `${fmtNum(kgTo(c.first.v, unit), 1)} → ${fmtNum(kgTo(c.last.v, unit), 1)}` : fmtNum(kgTo(c.last.v, unit), 1)}</td>
                    <td className={`tnum py-1.5 text-right font-semibold ${c.sessions < 2 ? "text-muted" : c.change > 0 ? "text-good" : c.change < 0 ? "text-warn" : "text-muted"}`}>
                      {c.sessions >= 2 ? `${signed(kgTo(c.change, unit), 1)} ${unit}` : "1 session"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {r.strength.noData.length > 0 && r.strength.changes.length > 0 && <p className="mt-2 text-xs text-muted">No sessions {word}: {r.strength.noData.map((x) => (x.includes("-") ? prettySlug(x) : x)).join(", ")}.</p>}
          <p className="mt-2 text-[11px] text-muted">Best Epley e1RM per session, first vs last session of the period ({unit}). Completed sessions only.</p>
        </Card>

        <Card className="print:break-inside-avoid">
          <CardTitle>Volume</CardTitle>
          {r.volume.sets === 0 ? <NoData>No completed sets {word}.</NoData> : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><div className="text-xs text-muted">Total ({unit})</div><div className="tnum text-xl font-bold text-ink">{fmtNum(kgTo(r.volume.totalKg, unit), 0)}</div>
                  <div className="text-xs text-muted">{r.volume.changePct !== null ? `${signed(r.volume.changePct, 0, "%")} vs previous` : r.volume.prevSets === 0 ? "No previous-period data" : "–"}</div></div>
                <div><div className="text-xs text-muted">Working sets</div><div className="tnum text-xl font-bold text-ink">{r.volume.sets}</div><div className="text-xs text-muted">{r.volume.prevSets} previous period</div></div>
              </div>
              {kind === "month" && r.volume.weekly.length > 1 && (
                <ChartBox height={150} className="mt-3" label="Weekly volume in the month">
                  <BarChart data={r.volume.weekly.map((w) => ({ ...w, label: shortDate(w.weekStart), v: kgTo(w.volumeKg, unit) }))} margin={{ top: 4, right: 0, bottom: 0, left: -8 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="label" {...axisProps} />
                    <YAxis {...axisProps} width={44} tickFormatter={(v: number) => (v >= 10000 ? `${fmtNum(v / 1000, 0)}k` : fmtNum(v, 0))} />
                    <Tooltip cursor={barCursor} content={tooltipFrom<{ weekStart: string; v: number; sets: number }>((d) => <TooltipCard title={`Week of ${shortDate(d.weekStart)}`} rows={[{ label: "Volume", value: `${fmtNum(d.v, 0)} ${unit}`, color: C.c1 }, { label: "Sets", value: d.sets }]} />)} />
                    <Bar dataKey="v" fill={C.c1} radius={[5, 5, 0, 0]} maxBarSize={26} isAnimationActive={animate} />
                  </BarChart>
                </ChartBox>
              )}
            </>
          )}
        </Card>

        <Card className="print:break-inside-avoid">
          <CardTitle action={<Link href="/progress?tab=bodyweight" className="text-xs text-peach hover:underline print:hidden">Details</Link>}>Bodyweight</CardTitle>
          {bw.weighIns === 0 ? <NoData>No weigh-ins {word}.</NoData> : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div><div className="text-xs text-muted">Average</div><div className="tnum text-xl font-bold text-ink">{fmtKg(bw.periodAvg, unit, 2)}</div></div>
                <div><div className="text-xs text-muted">Range</div><div className="tnum text-sm font-semibold text-ink">{fmtNum(kgTo(bw.min!, unit), 1)}–{fmtNum(kgTo(bw.max!, unit), 1)}</div></div>
                <div><div className="text-xs text-muted">Weigh-in days</div><div className="tnum text-xl font-bold text-ink">{bw.days}</div></div>
              </div>
              <p className="mt-3 text-sm text-ink">
                {bw.rate ? <>Rate {signed(kgTo(bw.rate.kgPerWeek, unit), 2)} {unit}/week ({signed(bw.rate.pctPerWeek, 2, "%")}/week)</> : <span className="text-muted">No rate: needs weekly averages from two weeks.</span>}
              </p>
              {bw.rate && <p className="text-xs text-muted">Weekly averages: week of {shortDate(bw.rate.from.weekStart)} {fmtKg(bw.rate.from.avgKg, unit, 2)} → week of {shortDate(bw.rate.to.weekStart)} {fmtKg(bw.rate.to.avgKg, unit, 2)}.</p>}
              {kind === "month" && bw.weekly.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {bw.weekly.map((w) => <li key={w.weekStart} className="flex justify-between"><span className="text-muted">Week of {shortDate(w.weekStart)} · {w.days} day{w.days === 1 ? "" : "s"}</span><span className="tnum text-ink">{fmtKg(w.avgKg, unit, 2)}</span></li>)}
                </ul>
              )}
            </>
          )}
        </Card>

        <Card className="print:break-inside-avoid">
          <CardTitle action={<Link href="/food" className="text-xs text-peach hover:underline print:hidden">Food log</Link>}>Nutrition</CardTitle>
          {n.daysLogged === 0 ? <NoData>No food logged {word}.</NoData> : (
            <>
              <div className="flex items-baseline justify-between text-sm"><span className="text-muted">Days logged</span><span className="tnum font-semibold text-ink">{n.daysLogged} of {r.daysElapsed}</span></div>
              <ProgressBar className="mt-1.5" value={n.completeness} tone={n.completeness >= 0.85 ? "good" : "accent"} />
              <p className="mt-3 mb-1.5 text-xs text-muted">Average per logged day (days without entries are left out, not counted as zero):</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {([["calories", "kcal", 0], ["protein", "g P", 0], ["carbs", "g C", 0], ["fat", "g F", 0], ["fiber", "g fibre", 0]] as const).map(([k, u, d]) => (
                  <div key={k} className="rounded-lg bg-bg/40 p-2 text-center">
                    <div className="tnum text-base font-bold text-ink">{n.avgPerLoggedDay[k] !== null ? fmtNum(n.avgPerLoggedDay[k], d) : "–"}</div>
                    <div className="text-[11px] text-muted">{u}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">Totals {word}: {n.totals.calories !== null ? `${fmtNum(n.totals.calories, 0)} kcal` : "– kcal"} · {n.totals.protein !== null ? `${fmtNum(n.totals.protein, 0)} g protein` : "– protein"} · {n.entries} entries</p>
              {(n.unknown.calories > 0 || n.unknown.protein > 0) && (
                <p className="mt-1 text-xs text-warn">{n.unknown.calories > 0 && `${n.unknown.calories} entr${n.unknown.calories === 1 ? "y" : "ies"} without calories`}{n.unknown.calories > 0 && n.unknown.protein > 0 && " · "}{n.unknown.protein > 0 && `${n.unknown.protein} without protein`} — totals are partial.</p>
              )}
            </>
          )}
        </Card>

        <Card className="print:break-inside-avoid">
          <CardTitle action={<Link href="/progress?tab=cardio" className="text-xs text-peach hover:underline print:hidden">Details</Link>}>Cardio</CardTitle>
          {r.cardio.sessions === 0 ? <NoData>No cardio {word}.</NoData> : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><div className="text-xs text-muted">Total</div><div className="tnum text-xl font-bold text-ink">{fmtMinutes(r.cardio.minutes)}</div><div className="text-xs text-muted">{r.cardio.sessions} session{r.cardio.sessions === 1 ? "" : "s"}</div></div>
                <div><div className="text-xs text-muted">Per week</div><div className="tnum text-xl font-bold text-ink">{r.cardio.perWeek !== null ? fmtMinutes(r.cardio.perWeek) : "–"}</div><div className="text-xs text-muted">usually 3–5 h</div></div>
              </div>
              <ul className="mt-3 space-y-1 text-sm">
                {r.cardio.byType.map((x) => <li key={x.type} className="flex justify-between"><span className="text-muted">{CARDIO_LABEL[x.type]} · {x.sessions}×</span><span className="tnum text-ink">{fmtMinutes(x.minutes)}</span></li>)}
              </ul>
            </>
          )}
        </Card>

        <Card className="print:break-inside-avoid md:col-span-2">
          <CardTitle action={<Link href="/progress?tab=recovery" className="text-xs text-peach hover:underline print:hidden">Details</Link>}>Recovery</CardTitle>
          {r.recovery.days === 0 ? <NoData>No check-ins {word}.</NoData> : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {CHECKIN_METRICS.map((m) => (
                  <div key={m.key} className="rounded-lg bg-bg/40 p-2.5">
                    <div className="text-xs text-muted">{m.label}</div>
                    <div className="tnum text-lg font-bold text-ink">{r.recovery.values[m.key] !== null ? `${fmtNum(r.recovery.values[m.key], 1)}${m.key === "sleepHours" ? " h" : "/5"}` : "–"}</div>
                    <div className="text-[11px] text-muted">{r.recovery.counts[m.key] ? `${r.recovery.counts[m.key]} day${r.recovery.counts[m.key] === 1 ? "" : "s"}` : "not recorded"}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">{r.recovery.days} check-in day{r.recovery.days === 1 ? "" : "s"} of {r.daysElapsed}. Averages use only days that recorded each item.</p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
