"use client";
import * as React from "react";
import Link from "next/link";
import { Dumbbell, ExternalLink } from "lucide-react";
import { AnimatedNumber, Card, EmptyState, NativeSelect, Skeleton, Stat, Switch, Tip } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { LoadType } from "@/lib/types";
import { inRange } from "@/lib/progress/range";
import { MAIN_LIFTS, comparePeriods, performedSets, personalRecords, sessionHistory } from "@/lib/progress/strength";
import { useChartAnimation, useExercises, useSessions, useSets } from "./data";
import { keyToMs } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { fmtKg, kgTo, prettySlug } from "./format";
import { Delta } from "./bits";
import { StrengthCharts, type StrengthPoint } from "./strength-charts";
import { PrTable } from "./strength-pr-table";
import { BlockComparison } from "./block-comparison";
import { VolumeTrend } from "./strength-volume-trend";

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

  const chartData: StrengthPoint[] = inRangeHist.map((h) => ({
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
            <label className="flex items-center gap-2 text-xs font-medium text-muted pointer-coarse:min-h-10">
              <Switch checked={includeIncomplete} onCheckedChange={setIncludeIncomplete} label="Include incomplete sessions" />
              Include abandoned / interrupted sessions
            </label>
            <Link href={`/training/exercises/${exerciseId}`} className="inline-flex items-center gap-1 text-xs font-semibold text-peach hover:underline pointer-coarse:min-h-10">
              Exercise details <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
        {loadType === "plates" && <p className="mt-3 text-xs text-muted">Smith machine: weights are plates only (bar weight unknown), so e1RM is relative to plate load.</p>}
        {loadType === "assisted" && <p className="mt-3 text-xs text-muted">Assisted exercise: weight is the assistance — less is harder. No e1RM or tonnage is calculated.</p>}
        {loadType === "bodyweight" && <p className="mt-3 text-xs text-muted">Bodyweight exercise: tracked by reps.</p>}
      </Card>

      <BlockComparison history={history} sessions={sessions} unit={unit} />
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
            <StrengthCharts chartData={chartData} domain={domain} unit={unit} loadType={loadType} weightLabel={weightLabel} animate={animate} />
          )}

          <PrTable prs={prsAll} unit={unit} loadType={loadType} />
        </>
      )}

      <VolumeTrend range={range} prev={prev} compare={compare} includeIncomplete={includeIncomplete} exercises={exercises} />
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
