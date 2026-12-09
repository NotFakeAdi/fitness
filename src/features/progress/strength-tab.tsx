"use client";
import * as React from "react";
import Link from "next/link";
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis,
} from "recharts";
import { Dumbbell, ExternalLink, Trophy } from "lucide-react";
import { AnimatedNumber, Badge, Card, CardTitle, EmptyState, NativeSelect, Skeleton, Stat, Switch, Tip } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { Exercise, LoadType, Muscle } from "@/lib/types";
import { eachWeek, inRange, rangeDays } from "@/lib/progress/range";
import {
  MAIN_LIFTS, comparePeriods, performedSets, personalRecords, sessionHistory, weeklyMuscleSets, weeklyVolume,
} from "@/lib/progress/strength";
import { useChartAnimation, useExercises, useSessions, useSets } from "./data";
import { C, ChartBox, Legend, TooltipCard, axisProps, barCursor, cursorProps, gridProps, keyToMs, shortDate, tickDate, tooltipFrom } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { fmtKg, fmtNum, kgTo, prettySlug, signed } from "./format";
import { Delta } from "./bits";

function timeDomain(keys: string[]): [number, number] {
  if (keys.length === 0) return [0, 1];
  const ms = keys.map(keyToMs);
  const min = Math.min(...ms), max = Math.max(...ms);
  const pad = Math.max(86_400_000, (max - min) * 0.04);
  return [min - pad, max + pad];
}

export function StrengthTab() {
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const sessions = useSessions();
  const sets = useSets();
  const exercises = useExercises();
  const animate = useChartAnimation();
  const { resolve, compare } = useRange();
  const [exerciseId, setExerciseId] = React.useState<string>(MAIN_LIFTS[0]);
  const [includeIncomplete, setIncludeIncomplete] = React.useState(false);

  const allPerformed = React.useMemo(
    () => (sets && sessions ? performedSets(sets, sessions, { includeIncomplete }) : []),
    [sets, sessions, includeIncomplete],
  );
  const earliest = allPerformed[0]?.dateKey ?? null;
  const { range, prev } = resolve(earliest);

  const ex = exercises?.get(exerciseId);
  const loadType: LoadType = ex?.loadType ?? "weight";
  const name = (id: string) => exercises?.get(id)?.name ?? prettySlug(id);

  const performed = React.useMemo(
    () => (sets && sessions ? performedSets(sets, sessions, { exerciseId, includeIncomplete, loadType }) : []),
    [sets, sessions, exerciseId, includeIncomplete, loadType],
  );
  const history = React.useMemo(() => sessionHistory(performed, loadType), [performed, loadType]);
  const inRangeHist = history.filter((h) => inRange(h.dateKey, range));
  const prsAll = React.useMemo(() => personalRecords(performed, loadType), [performed, loadType]);
  const e1rmCmp = comparePeriods(history, range, prev, (h) => h.bestE1rm);
  const topCmp = comparePeriods(history, range, prev, (h) => h.topSet?.weight ?? null, loadType === "assisted" ? "min" : "max");

  const otherIds = React.useMemo(() => {
    const ids = new Set(allPerformed.map((p) => p.exerciseId));
    for (const m of MAIN_LIFTS) ids.delete(m);
    return [...ids].sort((a, b) => name(a).localeCompare(name(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPerformed, exercises]);

  if (!sessions || !sets || !exercises) return <LoadingBlock />;

  const chartData = inRangeHist.map((h) => ({
    x: keyToMs(h.dateKey),
    dateKey: h.dateKey,
    e1rm: h.bestE1rm !== null ? kgTo(h.bestE1rm, unit) : null,
    top: h.topSet?.weight != null ? kgTo(h.topSet.weight, unit) : null,
    reps: h.topSet?.reps ?? null,
    volume: h.volumeKg !== null ? kgTo(h.volumeKg, unit) : null,
    sets: h.sets,
  }));
  const domain = timeDomain(inRangeHist.map((h) => h.dateKey));
  const weightLabel = loadType === "assisted" ? "Assistance" : loadType === "plates" ? "Plates" : "Weight";

  return (
    <div className="space-y-5">
      <RangeBar earliest={earliest} />
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <label className="block min-w-0 flex-1 sm:max-w-sm">
            <span className="mb-1.5 block text-xs font-medium text-muted">Exercise</span>
            <NativeSelect value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} aria-label="Exercise">
              <optgroup label="Main lifts">
                {MAIN_LIFTS.map((id) => <option key={id} value={id}>{name(id)}</option>)}
              </optgroup>
              {otherIds.length > 0 && (
                <optgroup label="Other exercises with history">
                  {otherIds.map((id) => <option key={id} value={id}>{name(id)}</option>)}
                </optgroup>
              )}
            </NativeSelect>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-muted">
              <Switch checked={includeIncomplete} onCheckedChange={setIncludeIncomplete} label="Include incomplete sessions" />
              Include abandoned / interrupted sessions
            </label>
            <Link href={`/training/exercises/${exerciseId}`} className="inline-flex items-center gap-1 text-xs font-semibold text-peach hover:underline">
              Exercise details <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
        {loadType === "plates" && <p className="mt-3 text-xs text-muted">Smith machine: weights are plates only (bar weight unknown), so e1RM is relative to plate load.</p>}
        {loadType === "assisted" && <p className="mt-3 text-xs text-muted">Assisted exercise: weight is the assistance — less is harder. No e1RM or tonnage is calculated.</p>}
        {loadType === "bodyweight" && <p className="mt-3 text-xs text-muted">Bodyweight exercise: tracked by reps.</p>}
      </Card>

      {history.length === 0 ? (
        <EmptyState
          icon={<Dumbbell className="h-8 w-8" />}
          title={`No completed sets of ${name(exerciseId)} yet`}
          body={includeIncomplete ? "Nothing logged for this exercise." : "Only completed sessions count. Switch on “include abandoned / interrupted” to see sets from unfinished sessions."}
          action={<Link href="/training" className="text-sm font-semibold text-peach hover:underline">Go to training</Link>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <Stat
                label={<span className="inline-flex items-center gap-1">Best e1RM <Tip content="Estimated one-rep max (Epley: weight × (1 + reps/30)), from sets of 1–12 reps. The best value in the selected range."><span className="cursor-help text-muted/70">ⓘ</span></Tip></span>}
                value={e1rmCmp.current !== null ? <AnimatedNumber value={kgTo(e1rmCmp.current, unit)} decimals={1} /> : "–"}
                unit={e1rmCmp.current !== null ? unit : undefined}
                sub={compare ? <Delta value={e1rmCmp.change !== null ? kgTo(e1rmCmp.change, unit) : null} pct={e1rmCmp.changePct} unit={unit} none="No previous-period data" /> : undefined}
              />
            </Card>
            <Card className="p-4">
              <Stat
                label={loadType === "assisted" ? "Least assistance" : "Heaviest top set"}
                value={topCmp.current !== null ? <AnimatedNumber value={kgTo(topCmp.current, unit)} decimals={2} /> : "–"}
                unit={topCmp.current !== null ? unit : undefined}
                sub={compare ? <Delta value={topCmp.change !== null ? kgTo(topCmp.change, unit) : null} pct={topCmp.changePct} unit={unit} invert={loadType === "assisted"} none="No previous-period data" /> : undefined}
              />
            </Card>
            <Card className="p-4">
              <Stat label="Sessions in range" value={<AnimatedNumber value={inRangeHist.length} />} sub={`${inRangeHist.reduce((s2, h) => s2 + h.sets, 0)} working sets`} />
            </Card>
            <Card className="p-4">
              <Stat
                label="Last session"
                value={history.length ? <span className="text-lg">{formatDateKey(history[history.length - 1].dateKey, { day: "numeric", month: "short" })}</span> : "–"}
                sub={history[history.length - 1].topSet ? `Top: ${history[history.length - 1].topSet!.weight !== null ? fmtKg(history[history.length - 1].topSet!.weight, unit, 2) : "BW"} × ${history[history.length - 1].topSet!.reps}` : undefined}
              />
            </Card>
          </div>

          {inRangeHist.length === 0 ? (
            <EmptyState title="No sessions in this range" body="Pick a longer range to see this exercise's history." />
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {loadType !== "assisted" && loadType !== "bodyweight" && (
                <Card className="lg:col-span-2">
                  <CardTitle>Estimated 1RM ({unit})</CardTitle>
                  <ChartBox height={240} label="Estimated one-rep max per session">
                    <ComposedChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                      <defs>
                        <linearGradient id="e1rmFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={C.c1} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={C.c1} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                      <YAxis {...axisProps} width={44} domain={["auto", "auto"]} tickFormatter={(v: number) => fmtNum(v, 0)} />
                      <Tooltip cursor={cursorProps} content={tooltipFrom<(typeof chartData)[number]>((d) => (
                        <TooltipCard title={formatDateKey(d.dateKey)} rows={[
                          { label: "e1RM", value: d.e1rm !== null ? `${fmtNum(d.e1rm, 1)} ${unit}` : "–", color: C.c1 },
                          { label: "Top set", value: d.top !== null ? `${fmtNum(d.top, 2)} × ${d.reps}` : "–" },
                        ]} />
                      ))} />
                      <Area type="monotone" dataKey="e1rm" stroke="none" fill="url(#e1rmFill)" isAnimationActive={animate} connectNulls />
                      <Line type="monotone" dataKey="e1rm" stroke={C.c1} strokeWidth={2.5} dot={{ r: 3, fill: C.c1, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={animate} connectNulls />
                    </ComposedChart>
                  </ChartBox>
                </Card>
              )}
              <Card>
                <CardTitle>Top set</CardTitle>
                <Legend className="mb-2" items={[{ label: `${weightLabel} (${unit})`, color: C.c2 }, { label: "Reps", color: C.c3, dot: true }]} />
                <ChartBox height={220} label="Top set weight and reps per session">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 0, bottom: 0, left: -8 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                    <YAxis yAxisId="w" {...axisProps} width={40} domain={["auto", "auto"]} tickFormatter={(v: number) => fmtNum(v, 0)} />
                    <YAxis yAxisId="r" orientation="right" {...axisProps} width={28} allowDecimals={false} domain={[0, "dataMax + 2"]} />
                    <Tooltip cursor={barCursor} content={tooltipFrom<(typeof chartData)[number]>((d) => (
                      <TooltipCard title={formatDateKey(d.dateKey)} rows={[
                        { label: weightLabel, value: d.top !== null ? `${fmtNum(d.top, 2)} ${unit}` : "BW", color: C.c2 },
                        { label: "Reps", value: d.reps ?? "–", color: C.c3 },
                      ]} />
                    ))} />
                    <Bar yAxisId="r" dataKey="reps" fill={C.c3} fillOpacity={0.35} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={animate} />
                    <Line yAxisId="w" type="monotone" dataKey="top" stroke={C.c2} strokeWidth={2.5} dot={{ r: 3, fill: C.c2, strokeWidth: 0 }} isAnimationActive={animate} connectNulls />
                  </ComposedChart>
                </ChartBox>
              </Card>
              <Card>
                <CardTitle>Session volume ({unit})</CardTitle>
                {chartData.some((d) => d.volume !== null) ? (
                  <ChartBox height={220} label="Volume per session">
                    <BarChart data={chartData} margin={{ top: 8, right: 0, bottom: 0, left: -4 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                      <YAxis {...axisProps} width={44} tickFormatter={(v: number) => fmtNum(v, 0)} />
                      <Tooltip cursor={barCursor} content={tooltipFrom<(typeof chartData)[number]>((d) => (
                        <TooltipCard title={formatDateKey(d.dateKey)} rows={[
                          { label: "Volume", value: d.volume !== null ? `${fmtNum(d.volume, 0)} ${unit}` : "–", color: C.c4 },
                          { label: "Working sets", value: d.sets },
                        ]} foot="Weight × reps over completed working sets (no warm-ups)." />
                      ))} />
                      <Bar dataKey="volume" fill={C.c4} radius={[6, 6, 0, 0]} maxBarSize={22} isAnimationActive={animate} />
                    </BarChart>
                  </ChartBox>
                ) : (
                  <p className="py-10 text-center text-sm text-muted">Volume isn&apos;t calculated for {loadType === "assisted" ? "assisted" : "bodyweight"} exercises.</p>
                )}
              </Card>
            </div>
          )}

          <PrTable prs={prsAll} unit={unit} loadType={loadType} />
        </>
      )}

      <VolumeTrend range={range} prev={prev} compare={compare} includeIncomplete={includeIncomplete} exercises={exercises} />
    </div>
  );
}

function PrTable({ prs, unit, loadType }: { prs: ReturnType<typeof personalRecords>; unit: "kg" | "lb"; loadType: LoadType }) {
  const [showAll, setShowAll] = React.useState(false);
  const rows = showAll ? prs.bestRepsAtWeight : prs.bestRepsAtWeight.slice(0, 6);
  const w = (v: number | null) => (v === null ? "BW" : fmtKg(v, unit, 2));
  return (
    <Card>
      <CardTitle action={<Badge tone="accent"><Trophy className="h-3 w-3" /> All time</Badge>}>Personal records</CardTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <PrTile label={loadType === "assisted" ? "Least assistance" : "Heaviest set"} value={prs.heaviest ? `${w(prs.heaviest.weight)} × ${prs.heaviest.reps}` : "–"} date={prs.heaviest?.dateKey} />
        <PrTile label="Best e1RM" value={prs.bestE1rm?.e1rm != null ? fmtKg(prs.bestE1rm.e1rm, unit, 1) : "–"} sub={prs.bestE1rm ? `${w(prs.bestE1rm.weight)} × ${prs.bestE1rm.reps}` : loadType === "assisted" || loadType === "bodyweight" ? "Not calculated for this load type" : undefined} date={prs.bestE1rm?.dateKey} />
        <PrTile label="Best session volume" value={prs.bestVolumeSession ? fmtKg(prs.bestVolumeSession.volumeKg, unit, 0) : "–"} date={prs.bestVolumeSession?.dateKey} />
      </div>
      {prs.bestRepsAtWeight.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Best reps at each weight</p>
          <div className="overflow-hidden rounded-xl border border-line/70">
            <table className="w-full text-sm">
              <thead className="bg-bg/40 text-xs text-muted">
                <tr><th className="px-3 py-2 text-left font-medium">{loadType === "assisted" ? "Assistance" : "Weight"}</th><th className="px-3 py-2 text-right font-medium">Reps</th><th className="px-3 py-2 text-right font-medium">e1RM</th><th className="px-3 py-2 text-right font-medium">Date</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.weight}`} className="border-t border-line/50">
                    <td className="tnum px-3 py-2 font-semibold text-ink">{w(r.weight)}</td>
                    <td className="tnum px-3 py-2 text-right">{r.reps}</td>
                    <td className="tnum px-3 py-2 text-right text-muted">{r.e1rm !== null ? fmtNum(kgTo(r.e1rm, unit), 1) : "–"}</td>
                    <td className="px-3 py-2 text-right text-muted">{formatDateKey(r.dateKey, { day: "numeric", month: "short" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {prs.bestRepsAtWeight.length > 6 && (
            <button type="button" className="mt-2 text-xs font-semibold text-peach hover:underline" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show fewer" : `Show all ${prs.bestRepsAtWeight.length} weights`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function PrTile({ label, value, sub, date }: { label: string; value: string; sub?: string; date?: string }) {
  return (
    <div className="rounded-xl border border-line/60 bg-bg/30 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="tnum mt-1 text-lg font-bold text-ink">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
      {date && <div className="mt-0.5 text-[11px] text-muted/80">{formatDateKey(date)}</div>}
    </div>
  );
}

function VolumeTrend({ range, prev, compare, includeIncomplete, exercises }: {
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

export function LoadingBlock() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-16" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      <Skeleton className="h-64" />
    </div>
  );
}
