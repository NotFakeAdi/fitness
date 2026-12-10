"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { getDb } from "@/lib/db";
import { formatDateKey } from "@/lib/time";
import type { WeightUnit, WorkoutSession } from "@/lib/types";
import type { SessionPerformance } from "@/lib/progress/strength";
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
  const latest = blocks.at(-1)?.[1].at(-1)?.topSet;
  const chart = blocks.flatMap(([, rows]) => rows).filter(row => row.topSet?.weight === latest?.weight)
    .map((row,i) => ({ session: i + 1, reps: row.topSet!.reps, date: row.dateKey }));
  return <Card>
    <h2 className="mb-4 text-2xl font-bold">Compare blocks</h2>
    <div className="grid gap-3 sm:grid-cols-2">{blocks.map(([id, rows]) => {
      const last = rows.at(-1)!;
      const set = last.topSet!;
      return <div key={id} className="rounded-xl bg-elevated p-4"><p className="text-sm text-muted">{programs?.find(p => p.id === id)?.name ?? "Previous programme"}</p>
        <p className="mt-2 text-2xl font-bold">{set.weight !== null && fmtKg(set.weight,unit) + " × "}{set.reps} reps</p>
        <p className="mt-1 text-xs text-muted">Latest top set · {formatDateKey(last.dateKey, { day: "numeric", month: "short", year: "numeric" })}</p></div>;
    })}</div>
    {blocks.length < 2 && <p className="mt-3 text-sm text-muted">Log this exercise in two programmes to compare their latest top sets.</p>}
    {chart.length > 1 && <div className="mt-5"><p className="mb-3 text-xs text-muted">Reps by session · {latest?.weight != null ? fmtKg(latest.weight,unit) : "Bodyweight"}</p>
      <ResponsiveContainer width="100%" height={155}><LineChart data={chart}><CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="session" stroke="var(--muted)" fontSize={11}/><YAxis allowDecimals={false} width={30} stroke="var(--muted)" fontSize={11}/>
        <Tooltip labelFormatter={(_,items) => { const d = items[0]?.payload?.date; return d ? formatDateKey(d) : ""; }} contentStyle={{background:"var(--surface)",borderColor:"var(--line)"}}/>
        <Line dataKey="reps" stroke="var(--good)" strokeWidth={3} dot={{fill:"var(--good)"}} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>}
  </Card>;
}
