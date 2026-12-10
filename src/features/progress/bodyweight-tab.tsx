"use client";
import * as React from "react";
import Link from "next/link";
import { CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, MoreHorizontal, Pencil, Plus, Scale, Target, Trash2 } from "lucide-react";
import { AnimatedNumber, Badge, Button, Card, CardTitle, EmptyState, Menu, ProgressBar, Stat, Tip } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { DEFAULT_TZ, formatDateKey, formatTime } from "@/lib/time";
import type { BodyweightEntry } from "@/lib/types";
import {
  dailyWeights, goalProgress, isFastLoss, rateBetween, rateOfChange, rollingAverage, weeklyAverages, weighInDaysThisWeek, weightTrend,
} from "@/lib/progress/bodyweight";
import { inRange } from "@/lib/progress/range";
import { mean } from "@/lib/progress/stats";
import { useBodyweights, useChartAnimation } from "./data";
import { C, ChartBox, Legend, TooltipCard, axisProps, cursorProps, gridProps, keyToMs, tickDate, tooltipFrom } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { WeighInSheet } from "./sheets";
import { softDelete } from "./write";
import { fmtKg, fmtNum, kgTo, signed } from "./format";
import { Delta, NoData } from "./bits";
import { LoadingBlock } from "./strength-tab";

const LOSS_GUIDE_PCT = 1;

export function BodyweightTab({ editId, onEditHandled }: { editId?: string | null; onEditHandled?: () => void }) {
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const tz = s?.timezone ?? DEFAULT_TZ;
  const today = useToday();
  const entries = useBodyweights();
  const animate = useChartAnimation();
  const { resolve, compare } = useRange();
  const [sheet, setSheet] = React.useState<{ open: boolean; entry: BodyweightEntry | null }>({ open: false, entry: null });
  const [listLimit, setListLimit] = React.useState(10);

  // Deep link: /progress?tab=bodyweight&edit=<id>
  React.useEffect(() => {
    if (!editId || !entries) return;
    const e = entries.find((x) => x.id === editId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (e) setSheet({ open: true, entry: e });
    onEditHandled?.();
  }, [editId, entries, onEditHandled]);

  const earliest = entries?.[0]?.dateKey ?? null;
  const { range, prev } = resolve(earliest);

  const derived = React.useMemo(() => {
    if (!entries) return null;
    const daily = dailyWeights(entries);
    const weekly = weeklyAverages(entries);
    const rolling = rollingAverage(daily, 7);
    const dailyIn = daily.filter((d) => inRange(d.dateKey, range));
    const trend = weightTrend(dailyIn);
    const rate = rateOfChange(weekly, 1, 4);
    const rollingByDay = new Map(rolling.map((r) => [r.dateKey, r]));
    const byDay = new Map<string, BodyweightEntry[]>();
    for (const e of entries) if (inRange(e.dateKey, range)) byDay.set(e.dateKey, [...(byDay.get(e.dateKey) ?? []), e]);
    const chart = dailyIn.map((d) => ({
      x: keyToMs(d.dateKey),
      dateKey: d.dateKey,
      weight: kgTo(d.weightKg, unit),
      avg: kgTo(rollingByDay.get(d.dateKey)!.avgKg, unit),
      avgN: rollingByDay.get(d.dateKey)!.n,
      trend: trend ? kgTo(trend.at(d.dateKey), unit) : null,
      entries: byDay.get(d.dateKey) ?? [],
    }));
    const avgIn = mean(dailyIn.map((d) => d.weightKg));
    const avgPrev = mean(daily.filter((d) => inRange(d.dateKey, prev)).map((d) => d.weightKg));
    return { daily, weekly, rolling, dailyIn, trend, rate, chart, avgIn, avgPrev };
  }, [entries, range, prev, unit]);

  if (!entries || !derived) return <LoadingBlock />;

  const latest = entries[entries.length - 1];
  const latestRolling = derived.rolling[derived.rolling.length - 1];
  const daysThisWeek = weighInDaysThisWeek(entries, today);
  const fast = isFastLoss(derived.rate, LOSS_GUIDE_PCT);
  const goal = s?.goals.bodyweightKg ?? null;
  const gp = goal !== null && latestRolling && derived.daily.length > 0
    ? goalProgress(derived.daily[0].weightKg, latestRolling.avgKg, goal, derived.rate?.kgPerWeek ?? null)
    : null;
  const listed = [...entries].filter((e) => inRange(e.dateKey, range)).reverse();
  const domainMs: [number, number] | undefined = derived.chart.length
    ? [derived.chart[0].x - 86_400_000, derived.chart[derived.chart.length - 1].x + 86_400_000]
    : undefined;

  const openNew = () => setSheet({ open: true, entry: null });

  return (
    <div className="space-y-5">
      <RangeBar earliest={earliest} />

      {entries.length === 0 ? (
        <EmptyState
          icon={<Scale className="h-8 w-8" />}
          title="No weigh-ins yet"
          body="Weigh yourself in the morning, 3–4 times a week. Weekly averages smooth out water and food swings."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Log weigh-in</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <Stat label="Latest" value={<AnimatedNumber value={kgTo(latest.weightKg, unit)} decimals={2} />} unit={unit} sub={`${formatDateKey(latest.dateKey, { day: "numeric", month: "short" })} · ${formatTime(latest.measuredAt, tz)}`} />
            </Card>
            <Card className="p-4">
              <Stat
                label="7-day average"
                value={latestRolling ? <AnimatedNumber value={kgTo(latestRolling.avgKg, unit)} decimals={2} /> : "–"}
                unit={unit}
                sub={latestRolling ? `${latestRolling.n} day${latestRolling.n === 1 ? "" : "s"} to ${formatDateKey(latestRolling.dateKey, { day: "numeric", month: "short" })}` : undefined}
              />
            </Card>
            <Card className={fast ? "border-warn/50 p-4" : "p-4"}>
              <Stat
                label={<span className="inline-flex items-center gap-1">Weekly rate <Tip content="Change between the latest weekly (Mon–Sun) average and the week before (or the nearest earlier week with weigh-ins, up to 4 weeks back), divided by the weeks between them. Percent is relative to the earlier week."><span className="cursor-help text-muted/70">ⓘ</span></Tip></span>}
                value={derived.rate ? signed(kgTo(derived.rate.kgPerWeek, unit), 2) : "–"}
                unit={derived.rate ? `${unit}/wk` : undefined}
                sub={derived.rate ? <span className={fast ? "font-semibold text-warn" : undefined}>{signed(derived.rate.pctPerWeek, 2, "%")} per week</span> : "Needs weigh-ins in two different weeks"}
              />
            </Card>
            <Card className="p-4">
              <Stat label="This week" value={<AnimatedNumber value={daysThisWeek} />} unit="of 3–4" sub={daysThisWeek >= 3 ? "Enough for a solid average" : "morning weigh-ins (Mon–Sun)"} />
            </Card>
          </div>

          {fast && derived.rate && (
            <div className="flex gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm" role="alert">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
              <div>
                <p className="font-semibold text-ink">Losing {fmtNum(Math.abs(derived.rate.pctPerWeek), 2)}% per week — faster than the ~{LOSS_GUIDE_PCT}% guide</p>
                <p className="mt-0.5 text-muted">
                  Week of {formatDateKey(derived.rate.from.weekStart, { day: "numeric", month: "short" })}: {fmtKg(derived.rate.from.avgKg, unit, 2)} → week of {formatDateKey(derived.rate.to.weekStart, { day: "numeric", month: "short" })}: {fmtKg(derived.rate.to.avgKg, unit, 2)}.
                  {" "}Losing this fast on a cut is one of your deload triggers; watch strength on the main lifts and consider eating a little more.
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardTitle action={<Button size="sm" onClick={openNew}><Plus className="h-4 w-4" /> Log</Button>}>Bodyweight ({unit})</CardTitle>
              {derived.chart.length === 0 ? (
                <NoData>No weigh-ins in this range.</NoData>
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <Legend items={[
                      { label: "Weigh-ins", color: C.c3, dot: true },
                      { label: "7-day average", color: C.c1 },
                      { label: "Trend", color: C.c2, dashed: true },
                    ]} />
                    {derived.trend && (
                      <Tip content={`Trend = straight line of best fit (least squares) through the daily weights in this range. Slope ${signed(kgTo(derived.trend.kgPerWeek, unit), 2)} ${unit}/week (${signed(derived.trend.pctPerWeek, 2, "%")}). It ignores day-to-day water and food swings; with few weigh-ins it can mislead.`}>
                        <span className="cursor-help text-xs text-muted">Trend {signed(kgTo(derived.trend.kgPerWeek, unit), 2)} {unit}/wk ⓘ</span>
                      </Tip>
                    )}
                  </div>
                  <ChartBox height={260} label="Bodyweight chart">
                    <ComposedChart data={derived.chart} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="x" type="number" scale="time" domain={domainMs} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                      <YAxis {...axisProps} width={44} domain={["dataMin - 0.5", "dataMax + 0.5"]} tickFormatter={(v: number) => fmtNum(v, 1)} />
                      <Tooltip cursor={cursorProps} content={tooltipFrom<(typeof derived.chart)[number]>((d) => (
                        <TooltipCard
                          title={formatDateKey(d.dateKey)}
                          rows={[
                            ...d.entries.map((e) => ({ label: formatTime(e.measuredAt, tz), value: fmtKg(e.weightKg, unit, 2), color: C.c3 })),
                            { label: `7-day avg (${d.avgN} d)`, value: `${fmtNum(d.avg, 2)} ${unit}`, color: C.c1 },
                            ...(d.trend !== null ? [{ label: "Trend", value: `${fmtNum(d.trend, 2)} ${unit}`, color: C.c2 }] : []),
                          ]}
                          foot={d.entries.find((e) => e.note)?.note}
                        />
                      ))} />
                      <Line type="monotone" dataKey="avg" stroke={C.c1} strokeWidth={2.5} dot={false} isAnimationActive={animate} />
                      <Line type="linear" dataKey="trend" stroke={C.c2} strokeWidth={1.5} strokeDasharray="6 5" dot={false} isAnimationActive={animate} />
                      <Line type="monotone" dataKey="weight" stroke="none" dot={{ r: 3.5, fill: C.c3, strokeWidth: 0 }} activeDot={{ r: 5.5, fill: C.c3 }} isAnimationActive={animate} />
                    </ComposedChart>
                  </ChartBox>
                </>
              )}
            </Card>

            <div className="space-y-5">
              <Card>
                <CardTitle>In this range</CardTitle>
                <div className="grid grid-cols-2 gap-3">
                  <Stat label="Average" value={derived.avgIn !== null ? fmtNum(kgTo(derived.avgIn, unit), 2) : "–"} unit={derived.avgIn !== null ? unit : undefined} sub={compare ? <Delta value={derived.avgIn !== null && derived.avgPrev !== null ? kgTo(derived.avgIn - derived.avgPrev, unit) : null} unit={unit} decimals={2} invert={s?.goals.phase === "cut"} neutral={!s?.goals.phase || s.goals.phase === "maintain"} none="No previous data" /> : undefined} />
                  <Stat label="Weigh-in days" value={derived.dailyIn.length} sub={`${listed.length} weigh-in${listed.length === 1 ? "" : "s"}`} />
                </div>
              </Card>
              <GoalCard gp={gp} unit={unit} goal={goal} />
            </div>
          </div>

          <WeeklyTable weekly={derived.weekly.filter((w) => w.weekStart <= range.end && w.weekStart >= addWeekPad(range.start))} unit={unit} />

          <Card>
            <CardTitle>Weigh-ins</CardTitle>
            {listed.length === 0 ? (
              <NoData>No weigh-ins in this range.</NoData>
            ) : (
              <ul className="divide-y divide-line/50">
                {listed.slice(0, listLimit).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{formatDateKey(e.dateKey)} <span className="font-normal text-muted">· {formatTime(e.measuredAt, tz)}</span></p>
                      {e.note && <p className="truncate text-xs text-muted">{e.note}</p>}
                    </div>
                    <span className="tnum text-base font-bold text-ink">{fmtKg(e.weightKg, unit, 2)}</span>
                    <Menu
                      trigger={<Button variant="ghost" size="icon" aria-label="Weigh-in actions"><MoreHorizontal className="h-4 w-4" /></Button>}
                      items={[
                        { label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: () => setSheet({ open: true, entry: e }) },
                        { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void softDelete("bodyweights", e.id, "Weigh-in") },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
            {listed.length > listLimit && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setListLimit((n) => n + 20)}>Show more ({listed.length - listLimit})</Button>
            )}
          </Card>
        </>
      )}

      <WeighInSheet open={sheet.open} onOpenChange={(v) => setSheet((p) => ({ ...p, open: v }))} entry={sheet.entry} />
    </div>
  );
}

/** Weeks whose Monday is up to 6 days before the range start still overlap it. */
function addWeekPad(start: string) {
  const [y, m, d] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 6)).toISOString().slice(0, 10);
}

function GoalCard({ gp, unit, goal }: { gp: ReturnType<typeof goalProgress> | null; unit: "kg" | "lb"; goal: number | null }) {
  if (goal === null) {
    return (
      <Card>
        <CardTitle>Goal</CardTitle>
        <p className="text-sm text-muted">No bodyweight goal set.</p>
        <Link href="/profile/settings" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-peach hover:underline pointer-coarse:min-h-10"><Target className="h-4 w-4" /> Set a goal</Link>
      </Card>
    );
  }
  if (!gp) return null;
  const reached = gp.direction === "lose" ? gp.currentKg <= gp.goalKg : gp.direction === "gain" ? gp.currentKg >= gp.goalKg : true;
  return (
    <Card>
      <CardTitle action={<Link href="/profile/settings" className="text-xs text-muted hover:text-ink">Edit</Link>}>Goal · {fmtKg(gp.goalKg, unit, 1)}</CardTitle>
      <ProgressBar value={gp.fraction} tone={reached ? "good" : "accent"} />
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span>Start {fmtKg(gp.startKg, unit, 1)}</span>
        <span>Now {fmtKg(gp.currentKg, unit, 1)} <span className="text-muted/70">(7-day avg)</span></span>
      </div>
      <p className="mt-3 text-sm text-ink">
        {reached ? "Goal reached." : `${fmtKg(Math.abs(gp.remainingKg), unit, 1)} to go`}
        {!reached && gp.etaWeeks !== null && <span className="text-muted"> · ~{fmtNum(Math.ceil(gp.etaWeeks), 0)} weeks at the current weekly rate</span>}
      </p>
      <p className="mt-1 text-[11px] text-muted">Start = your first logged day.</p>
    </Card>
  );
}

function WeeklyTable({ weekly, unit }: { weekly: ReturnType<typeof weeklyAverages>; unit: "kg" | "lb" }) {
  if (weekly.length === 0) return null;
  const rows = [...weekly].reverse();
  return (
    <Card>
      <CardTitle action={<Tip content="Mean of each day's weigh-ins, Monday to Sunday. Weeks without weigh-ins are skipped, never filled in."><span className="cursor-help text-xs text-muted">How?</span></Tip>}>Weekly averages</CardTitle>
      <div className="overflow-hidden rounded-xl border border-line/70">
        <table className="w-full text-sm">
          <thead className="bg-bg/40 text-xs text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Week of</th>
              <th className="px-3 py-2 text-right font-medium">Average</th>
              <th className="hidden px-3 py-2 text-right font-medium min-[420px]:table-cell">Days</th>
              <th className="px-3 py-2 text-right font-medium">Change / wk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w, i) => {
              const before = rows[i + 1];
              const r = before ? rateBetween(before, w) : null;
              const fast = isFastLoss(r, LOSS_GUIDE_PCT);
              return (
                <tr key={w.weekStart} className="border-t border-line/50">
                  <td className="px-3 py-2 text-ink">{formatDateKey(w.weekStart, { day: "numeric", month: "short", year: "2-digit" })}</td>
                  <td className="tnum px-3 py-2 text-right font-semibold text-ink">{fmtNum(kgTo(w.avgKg, unit), 2)}</td>
                  <td className="tnum hidden px-3 py-2 text-right text-muted min-[420px]:table-cell">{w.days}</td>
                  <td className={`tnum px-3 py-2 text-right ${fast ? "font-semibold text-warn" : "text-muted"}`}>
                    {r ? <>{signed(kgTo(r.kgPerWeek, unit), 2)} <span className="text-xs">({signed(r.pctPerWeek, 1, "%")})</span></> : "–"}
                    {fast && <Badge tone="warn" className="ml-1.5 hidden sm:inline-flex">fast</Badge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
