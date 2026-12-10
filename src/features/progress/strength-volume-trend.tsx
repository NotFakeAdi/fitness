"use client";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardTitle, Tip } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { Exercise, Muscle } from "@/lib/types";
import { eachWeek, inRange, rangeDays } from "@/lib/progress/range";
import { performedSets, weeklyMuscleSets, weeklyVolume } from "@/lib/progress/strength";
import { useChartAnimation, useSessions, useSets } from "./data";
import { C, ChartBox, TooltipCard, axisProps, barCursor, gridProps, shortDate, tooltipFrom } from "./chart-kit";
import { fmtKg, fmtNum, kgTo, signed } from "./format";

/** Weekly volume across all exercises, and sets per muscle per week. */
export function VolumeTrend({ range, prev, compare, includeIncomplete, exercises }: {
  range: { start: string; end: string }; prev: { start: string; end: string }; compare: boolean; includeIncomplete: boolean; exercises: Map<string, Exercise>;
}) {
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const sessions = useSessions();
  const sets = useSets();
  const animate = useChartAnimation();
  const loadTypes = React.useMemo(() => new Map([...exercises].map(([id, e]) => [id, e.loadType])), [exercises]);
  const performed = React.useMemo(() => (sets && sessions ? performedSets(sets, sessions, { includeIncomplete }) : []), [sets, sessions, includeIncomplete]);
  const cur = performed.filter((p) => inRange(p.dateKey, range));
  const before = performed.filter((p) => inRange(p.dateKey, prev));
  const weekly = weeklyVolume(cur, loadTypes);
  const weeks = eachWeek(range);
  const byWeek = new Map(weekly.map((w) => [w.weekStart, w]));
  const data = weeks.map((ws) => {
    const w = byWeek.get(ws);
    return { ws, label: shortDate(ws), volume: w ? kgTo(w.volumeKg, unit) : 0, sets: w?.sets ?? 0, sessions: w?.sessions ?? 0, logged: !!w };
  });
  const tonnage = (xs: typeof cur) => xs.reduce((s2, x) => (loadTypes.get(x.exerciseId) === "assisted" || x.weight === null ? s2 : s2 + x.weight * x.reps), 0);
  const total = tonnage(cur), prevTotal = tonnage(before);
  const nWeeks = Math.max(1, rangeDays(range) / 7);

  const muscleWeeks = weeklyMuscleSets(cur, exercises);
  const muscleTotals = new Map<Muscle, number>();
  let unmapped = 0;
  for (const w of muscleWeeks) {
    unmapped += w.unmapped;
    for (const [m, n] of Object.entries(w.counts) as [Muscle, number][]) muscleTotals.set(m, (muscleTotals.get(m) ?? 0) + n);
  }
  const muscles = [...muscleTotals.entries()].map(([m, n]) => ({ m, perWeek: n / nWeeks })).sort((a, b) => b.perWeek - a.perWeek);
  const maxPw = Math.max(1, ...muscles.map((x) => x.perWeek));

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardTitle action={compare ? <span className="text-xs text-muted">{prevTotal > 0 ? <>vs previous: <span className={total >= prevTotal ? "text-good" : "text-warn"}>{signed(((total - prevTotal) / prevTotal) * 100, 0, "%")}</span></> : "No previous-period data"}</span> : undefined}>
          Weekly volume · all exercises ({unit})
        </CardTitle>
        {cur.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">No completed sets in this range.</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-muted">Total {fmtKg(total, unit, 0)} · {cur.length} working sets</p>
            <ChartBox height={220} label="Weekly training volume">
              <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: -4 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} minTickGap={12} />
                <YAxis {...axisProps} width={48} tickFormatter={(v: number) => (v >= 10000 ? `${fmtNum(v / 1000, 0)}k` : fmtNum(v, 0))} />
                <Tooltip cursor={barCursor} content={tooltipFrom<(typeof data)[number]>((d) => (
                  <TooltipCard title={`Week of ${formatDateKey(d.ws, { day: "numeric", month: "short" })}`} rows={d.logged ? [
                    { label: "Volume", value: `${fmtNum(d.volume, 0)} ${unit}`, color: C.c1 },
                    { label: "Working sets", value: d.sets },
                    { label: "Sessions", value: d.sessions },
                  ] : [{ label: "No completed sets", value: "" }]} />
                ))} />
                <Bar dataKey="volume" fill={C.c1} radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={animate} />
              </BarChart>
            </ChartBox>
          </>
        )}
      </Card>
      <Card className="lg:col-span-2">
        <CardTitle action={<Tip content="Each completed, non-warm-up set counts once for every primary muscle of its exercise, averaged over the weeks in the range."><span className="cursor-help text-xs text-muted">How?</span></Tip>}>Sets per muscle / week</CardTitle>
        {muscles.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">{cur.length === 0 ? "No completed sets in this range." : "These exercises have no muscle data in the library yet."}</p>
        ) : (
          <ul className="space-y-2">
            {muscles.map(({ m, perWeek }) => (
              <li key={m} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                <span className="truncate capitalize text-muted">{m}</span>
                <span className="h-2 overflow-hidden rounded-full bg-bg/70"><span className="block h-full rounded-full bg-[var(--chart-2)] transition-[width] duration-500" style={{ width: `${(perWeek / maxPw) * 100}%` }} /></span>
                <span className="tnum text-right font-semibold text-ink">{fmtNum(perWeek, 1)}</span>
              </li>
            ))}
          </ul>
        )}
        {unmapped > 0 && muscles.length > 0 && <p className="mt-3 text-[11px] text-muted">{unmapped} set{unmapped === 1 ? "" : "s"} from exercises without muscle data not counted.</p>}
      </Card>
    </div>
  );
}
