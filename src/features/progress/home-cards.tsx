"use client";
/**
 * Progress cards for the Home screen. Each reads its own data and has a
 * proper empty state. Log sheets are shared with the progress pages.
 */
import * as React from "react";
import Link from "next/link";
import { Line, LineChart, YAxis } from "recharts";
import { BedDouble, ChevronRight, HeartPulse, ListTree, Plus, Ruler, Scale } from "lucide-react";
import { AnimatedNumber, Badge, Button, Card, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { DEFAULT_TZ, formatDateKey, formatTime, weekStart } from "@/lib/time";
import { cn } from "@/lib/cn";
import { dailyWeights, isFastLoss, rateOfChange, rollingAverage, weeklyAverages, weighInDaysThisWeek } from "@/lib/progress/bodyweight";
import { weeklyCardio } from "@/lib/progress/cardio";
import { checkInFor } from "@/lib/progress/recovery";
import { useBodyweights, useCardio, useChartAnimation, useCheckins } from "./data";
import { C, ChartBox } from "./chart-kit";
import { CARDIO_LABEL, CardioSheet, CheckInSheet, MeasurementSheet, WeighInSheet, useLogSheets } from "./sheets";
import { distanceUnitOf, fmtKg, fmtMinutes, fmtNum, kgTo, kmTo, signed } from "./format";
import { cardioDetail } from "./cardio-tab";
import { useTimeline } from "./timeline-view";
import { TimelineRow } from "./timeline-item";

export { WeighInSheet, CardioSheet, CheckInSheet, MeasurementSheet, useLogSheets };

export function BodyweightCard({ className }: { className?: string }) {
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const tz = s?.timezone ?? DEFAULT_TZ;
  const today = useToday();
  const entries = useBodyweights();
  const animate = useChartAnimation();
  const [open, setOpen] = React.useState(false);

  const d = React.useMemo(() => {
    if (!entries || entries.length === 0) return null;
    const daily = dailyWeights(entries);
    const rolling = rollingAverage(daily, 7);
    const rate = rateOfChange(weeklyAverages(entries), 1, 4);
    const spark = rolling.slice(-30).map((r) => ({ v: kgTo(r.avgKg, unit) }));
    return { latest: entries[entries.length - 1], avg: rolling[rolling.length - 1], rate, spark };
  }, [entries, unit]);

  return (
    <Card className={className}>
      <CardTitle variant="section" action={<Link href="/progress?tab=bodyweight" className="text-xs font-semibold text-lavender hover:text-ink">Progress</Link>}>Bodyweight</CardTitle>
      {!entries ? <Skeleton className="h-24" /> : !d ? (
        <EmptyState className="py-6" icon={<Scale className="h-6 w-6" />} title="No weigh-ins yet" body="Morning weigh-ins, 3–4 a week." action={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Log weigh-in</Button>} />
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight text-ink"><AnimatedNumber value={kgTo(d.avg.avgKg, unit)} decimals={1} /></span>
                <span className="text-sm text-muted">{unit}</span>
              </div>
              <p className="mt-0.5 text-xs text-muted">7-day average</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)} aria-label="Log weigh-in"><Plus className="h-4 w-4" /></Button>
          </div>
          {d.spark.length >= 2 && (
            <ChartBox height={56} className="mt-3" label="Bodyweight 7-day average, last 30 weigh-in days">
              <LineChart data={d.spark} margin={{ top: 4, right: 2, bottom: 4, left: 2 }}>
                <YAxis hide domain={["dataMin - 0.3", "dataMax + 0.3"]} />
                <Line type="monotone" dataKey="v" stroke={C.c1} strokeWidth={2} dot={false} isAnimationActive={animate} />
              </LineChart>
            </ChartBox>
          )}
          <p className="mt-3 border-t border-line/70 pt-2 text-xs text-muted">
            Last weigh-in · {fmtKg(d.latest.weightKg, unit, 2)} · {formatDateKey(d.latest.dateKey, { day: "numeric", month: "short" })} {formatTime(d.latest.measuredAt, tz)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {d.rate ? (
              <Badge tone={isFastLoss(d.rate) ? "warn" : "neutral"}>{signed(kgTo(d.rate.kgPerWeek, unit), 2)} {unit}/wk · {signed(d.rate.pctPerWeek, 2, "%")}</Badge>
            ) : <span className="text-muted">Weekly rate needs two weeks of weigh-ins</span>}
            <span className="text-muted">{weighInDaysThisWeek(entries, today)} of 3–4 this week</span>
          </div>
        </>
      )}
      <WeighInSheet open={open} onOpenChange={setOpen} />
    </Card>
  );
}

export function RecentCardioCard({ className, showGoal = true }: { className?: string; showGoal?: boolean }) {
  const s = useSettings();
  const du = distanceUnitOf(s);
  const today = useToday();
  const entries = useCardio();
  const [open, setOpen] = React.useState(false);
  const start = weekStart(today);
  const thisWeek = entries?.filter((entry) => entry.dateKey >= start && entry.dateKey <= today) ?? [];
  const week = weeklyCardio(thisWeek)[0];
  const distance = thisWeek.reduce<number | null>((sum, entry) =>
    entry.distanceKm === null ? sum : (sum ?? 0) + entry.distanceKm, null);
  const recent = entries ? [...entries].reverse().slice(0, 3) : [];
  const minutes = week?.minutes ?? 0;

  return (
    <Card className={className} role="region" aria-label="Cardio summary">
      <CardTitle variant="section" action={<Link href="/progress?tab=cardio" className="text-xs font-semibold text-lavender hover:text-ink">View log</Link>}>{showGoal ? "Cardio" : "Cardio this week"}</CardTitle>
      {!entries ? <Skeleton className="h-24" /> : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight text-ink"><AnimatedNumber value={minutes} /></span>
                <span className="text-sm text-muted">min this week</span>
              </div>
              {showGoal
                ? <p className="text-xs text-muted">{fmtMinutes(minutes)} of the usual 3–5 h</p>
                : <p className="tnum text-xs text-muted">
                    {week?.sessions ?? 0} {week?.sessions === 1 ? "session" : "sessions"}
                    {distance !== null && <> · {fmtNum(kmTo(distance, du), 2)} {du} recorded</>}
                  </p>}
            </div>
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)} aria-label="Log cardio"><Plus className="h-4 w-4" /></Button>
          </div>
          {showGoal && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg/70"><div className="h-full rounded-full bg-[var(--chart-2)] transition-[width] duration-500" style={{ width: `${Math.min(100, (minutes / 300) * 100)}%` }} /></div>}
          {recent.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No cardio logged yet.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {recent.map((e) => (
                <li key={e.id}>
                  <Link href={`/progress?tab=cardio&edit=${e.id}`} className="flex items-center justify-between gap-2 rounded-lg text-sm hover:text-peach">
                    <span className="min-w-0 truncate text-ink">{CARDIO_LABEL[e.type]} <span className="text-muted">· {formatDateKey(e.dateKey, { weekday: "short", day: "numeric" })}{cardioDetail(e, du) ? ` · ${cardioDetail(e, du)}` : ""}</span></span>
                    <span className="tnum shrink-0 text-muted">{e.durationMin} min</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <CardioSheet open={open} onOpenChange={setOpen} />
    </Card>
  );
}

export function RecentActivityCard({ className, limit = 6 }: { className?: string; limit?: number }) {
  const items = useTimeline();
  return (
    <Card className={className}>
      <CardTitle action={<Link href="/progress/timeline" className="text-xs text-muted hover:text-ink">All activity</Link>}>Recent activity</CardTitle>
      {!items ? <Skeleton className="h-40" /> : items.length === 0 ? (
        <EmptyState className="py-6" icon={<ListTree className="h-6 w-6" />} title="Nothing logged yet" body="Workouts, food, weigh-ins and check-ins appear here." />
      ) : (
        <div className="-mx-2">
          {items.slice(0, limit).map((it) => (
            <div key={it.key} className="flex items-center">
              <span className="w-12 shrink-0 pl-2 text-[11px] text-muted">{formatDateKey(it.dateKey, { day: "numeric", month: "short" })}</span>
              <div className="min-w-0 flex-1"><TimelineRow item={it} compact /></div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Buttons that open the weigh-in, cardio, check-in and measurement sheets. */
export function QuickLogActions({ className, showMeasurements = false, layout = "tiles" }: { className?: string; showMeasurements?: boolean; layout?: "tiles" | "dashboard" }) {
  const today = useToday();
  const checkins = useCheckins();
  const { open, sheets } = useLogSheets();
  const checked = checkins ? !!checkInFor(checkins, today) : false;
  const dashboard = layout === "dashboard";
  if (dashboard) {
    const actions = [
      { label: "Weigh-in", Icon: Scale, run: () => open("weighin") },
      { label: "Log cardio", Icon: HeartPulse, run: () => open("cardio") },
      { label: checked ? "Edit check-in" : "Check-in", Icon: BedDouble, run: () => open("checkin", today) },
    ];
    return (
      <section aria-label="Quick log" className={cn("grid grid-cols-3 gap-2 lg:block lg:rounded-2xl lg:border lg:border-line/40 lg:bg-surface lg:p-4", className)}>
        <h3 className="mb-2 hidden text-sm font-semibold lg:block">Quick log</h3>
        {actions.map(({ label, Icon, run }) => (
          <button key={label} type="button" onClick={run} className="flex min-h-12 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-line/70 bg-surface px-1 py-2 text-center text-[11px] font-semibold hover:bg-elevated lg:flex-row lg:gap-3 lg:rounded-none lg:border-0 lg:border-t lg:bg-transparent lg:px-1 lg:text-left lg:text-sm lg:font-medium">
            <Icon className="size-4 shrink-0 text-lavender lg:size-[18px]" />
            <span className="lg:flex-1">{label}</span>
            <ChevronRight className="hidden size-4 text-muted lg:block" />
          </button>
        ))}
        {sheets}
      </section>
    );
  }
  const btn = "flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-line/70 bg-surface/80 px-2 py-3 text-xs font-semibold text-ink transition-colors hover:border-muted/60 hover:bg-elevated active:scale-[0.98]";
  return (
    <div className={cn("grid gap-2", showMeasurements ? "grid-cols-4" : "grid-cols-3", className)}>
      <button type="button" className={btn} onClick={() => open("weighin")}><Scale className="h-5 w-5 text-info" /> Weigh-in</button>
      <button type="button" className={btn} onClick={() => open("cardio")}><HeartPulse className="h-5 w-5 text-[var(--chart-2)]" /> Cardio</button>
      <button type="button" className={btn} onClick={() => open("checkin", today)}>
        <BedDouble className="h-5 w-5 text-warn" /> {checked ? "Edit check-in" : "Check-in"}
      </button>
      {showMeasurements && <button type="button" className={btn} onClick={() => open("measurement")}><Ruler className="h-5 w-5 text-peach" /> Measure</button>}
      {sheets}
    </div>
  );
}
