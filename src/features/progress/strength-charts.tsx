"use client";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardTitle } from "@/components/ui";
import { formatDateKey } from "@/lib/time";
import type { LoadType, WeightUnit } from "@/lib/types";
import { C, ChartBox, Legend, TooltipCard, axisProps, barCursor, cursorProps, gridProps, tickDate, tooltipFrom } from "./chart-kit";
import { fmtNum } from "./format";

/** One session of the selected exercise, in display units. */
export interface StrengthPoint {
  x: number;
  dateKey: string;
  e1rm: number | null;
  top: number | null;
  reps: number | null;
  volume: number | null;
  sets: number;
}

/** e1RM, top-set and session-volume charts for one exercise. */
export function StrengthCharts({ chartData, domain, unit, loadType, weightLabel, animate }: {
  chartData: StrengthPoint[]; domain: [number, number]; unit: WeightUnit; loadType: LoadType; weightLabel: string; animate: boolean;
}) {
  return (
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
              <Tooltip cursor={cursorProps} content={tooltipFrom<StrengthPoint>((d) => (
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
            <YAxis yAxisId="r" orientation="right" {...axisProps} width={28} allowDecimals={false} domain={[0, (max: number) => max + 2 + (max % 2)]} />
            <Tooltip cursor={barCursor} content={tooltipFrom<StrengthPoint>((d) => (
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
              <Tooltip cursor={barCursor} content={tooltipFrom<StrengthPoint>((d) => (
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
  );
}
