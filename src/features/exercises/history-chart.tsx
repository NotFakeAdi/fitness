"use client";
import * as React from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useReducedMotionConfig } from "motion/react";
import type { LoadType, WeightUnit } from "@/lib/types";
import { fmtNum, kgTo } from "@/lib/units";
import { formatDateKey } from "@/lib/time";
import type { HistorySession } from "@/lib/exercises/history";

interface Point {
  dateKey: string;
  label: string;
  top: number | null;
  e1rm: number | null;
  reps: number;
  name: string;
  setText: string;
}

/** Top set (and e1RM where it means something) per session, oldest to newest. One y-axis, one unit. */
export function HistoryChart({ sessions, loadType, unit }: { sessions: HistorySession[]; loadType: LoadType; unit: WeightUnit }) {
  const reduce = useReducedMotionConfig() ?? false;
  const showE1rm = loadType === "weight" || loadType === "plates";
  const repsOnly = loadType === "bodyweight" && sessions.every((s) => s.top.weight === null || s.top.weight === 0);

  const data: Point[] = [...sessions].reverse().map((s) => {
    const w = s.top.weight === null ? null : kgTo(s.top.weight, unit);
    return {
      dateKey: s.dateKey,
      label: formatDateKey(s.dateKey, { day: "numeric", month: "short" }),
      top: repsOnly ? s.top.reps : w,
      e1rm: showE1rm && s.bestE1rm !== null ? kgTo(s.bestE1rm, unit) : null,
      reps: s.top.reps,
      name: s.name,
      setText: w === null ? `${s.top.reps} reps` : `${fmtNum(w, 2)} ${unit} × ${s.top.reps}`,
    };
  });

  const topLabel = repsOnly ? "Top set reps" : loadType === "assisted" ? "Assistance" : loadType === "plates" ? "Top set (plates)" : "Top set";
  const yUnit = repsOnly ? "reps" : unit;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-[var(--chart-1)]" />{topLabel}</span>
        {showE1rm && (
          <span className="inline-flex items-center gap-1.5">
            <svg width="16" height="2" className="overflow-visible"><line x1="0" y1="1" x2="16" y2="1" stroke="var(--chart-2)" strokeWidth="2" strokeDasharray="4 3" /></svg>
            Estimated 1RM
          </span>
        )}
        {loadType === "assisted" && <span>Lower is stronger</span>}
      </div>
      <div className="h-56 w-full sm:h-64" role="img" aria-label={`${topLabel} over ${data.length} sessions`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeOpacity={0.5} strokeDasharray="3 4" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} minTickGap={16} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
              domain={["auto", "auto"]}
              tickFormatter={(v: number) => fmtNum(v, 1)}
              allowDecimals
            />
            <Tooltip
              cursor={{ stroke: "var(--muted)", strokeOpacity: 0.4, strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = active && payload?.[0] ? (payload[0].payload as Point) : null;
                if (!p) return null;
                return (
                  <div className="rounded-xl border border-line bg-elevated px-3 py-2 text-xs shadow-2xl">
                    <p className="font-semibold text-ink">{formatDateKey(p.dateKey)}</p>
                    <p className="text-muted">{p.name}</p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-ink">
                      <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />
                      {loadType === "assisted" ? "Assistance" : "Top set"} <span className="tnum font-semibold">{p.setText}</span>
                    </p>
                    {p.e1rm !== null && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-ink">
                        <span className="h-2 w-2 rounded-full bg-[var(--chart-2)]" />
                        e1RM <span className="tnum font-semibold">{fmtNum(p.e1rm, 1)} {yUnit}</span>
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Line
              type="monotone"
              dataKey="top"
              name={topLabel}
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={{ r: 3.5, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
              connectNulls
              isAnimationActive={!reduce}
            />
            {showE1rm && (
              <Line
                type="monotone"
                dataKey="e1rm"
                name="Estimated 1RM"
                stroke="var(--chart-2)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4.5, fill: "var(--chart-2)", stroke: "var(--surface)", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={!reduce}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
