"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardTitle } from "@/components/ui";
import { getDb } from "@/lib/db";
import { formatDateKey } from "@/lib/time";
import type { WeightUnit, WorkoutSession } from "@/lib/types";
import type { SessionPerformance } from "@/lib/progress/strength";
import { C, ChartBox, TooltipCard, axisProps, cursorProps, gridProps, tooltipFrom } from "./chart-kit";
import { fmtKg } from "./format";

export function BlockComparison({ history, sessions, unit }: {
  history: SessionPerformance[]; sessions: WorkoutSession[]; unit: WeightUnit;
}) {
  const programs = useLiveQuery(() => getDb().programs.toArray(), []);
  const bySession = new Map(sessions.map(s => [s.id, s.programId]));
  const groups = new Map<string, SessionPerformance[]>();
  for (const point of history) {
    const id = bySession.get(point.sessionId);
    if (!id || !point.topSet) continue;
    const rows = groups.get(id) ?? [];
    rows.push(point);
    groups.set(id, rows);
  }
  const blocks = [...groups].sort((a,b) => a[1].at(-1)!.dateKey.localeCompare(b[1].at(-1)!.dateKey)).slice(-2);
  if (blocks.length === 0) return null;
  const latest = blocks.at(-1)?.[1].at(-1)?.topSet;
  const chart = blocks.flatMap(([, rows]) => rows).filter(row => row.topSet?.weight === latest?.weight)
    .map((row,i) => ({ session: i + 1, reps: row.topSet!.reps, date: row.dateKey }));
  return (
    <Card>
      <CardTitle>Compare blocks</CardTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {blocks.map(([id, rows], i) => {
          const last = rows.at(-1)!;
          const set = last.topSet!;
          const current = i === blocks.length - 1;
          return (
            <div key={id} className={current ? "rounded-xl border border-peach/40 bg-peach/8 p-4" : "rounded-xl border border-line/60 bg-bg/30 p-4"}>
              <p className="truncate text-xs font-medium text-muted">{programs?.find(p => p.id === id)?.name ?? "Previous programme"}</p>
              <p className="tnum mt-1.5 text-2xl font-bold tracking-tight text-ink">
                {set.weight !== null && <>{fmtKg(set.weight, unit)} <span className="text-muted">×</span> </>}{set.reps}
                <span className="ml-1 text-sm font-medium text-muted">reps</span>
              </p>
              <p className="mt-1 text-[11px] text-muted">{formatDateKey(last.dateKey, { day: "numeric", month: "short", year: "numeric" })}</p>
            </div>
          );
        })}
      </div>
      {blocks.length < 2 && <p className="mt-3 text-xs text-muted">Needs a second programme</p>}
      {chart.length > 1 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-medium text-muted">Reps by session · {latest?.weight != null ? fmtKg(latest.weight, unit) : "Bodyweight"}</p>
          <ChartBox height={155} label="Reps by session at the latest top-set weight">
            <LineChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="session" {...axisProps} />
              <YAxis allowDecimals={false} width={36} {...axisProps} />
              <Tooltip cursor={cursorProps} content={tooltipFrom<(typeof chart)[number]>((d) => (
                <TooltipCard title={formatDateKey(d.date)} rows={[{ label: "Reps", value: d.reps, color: C.good }]} />
              ))} />
              <Line dataKey="reps" stroke={C.good} strokeWidth={2.5} dot={{ r: 3, fill: C.good, strokeWidth: 0 }} isAnimationActive={false} />
            </LineChart>
          </ChartBox>
        </div>
      )}
    </Card>
  );
}
