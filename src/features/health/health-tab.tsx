"use client";
/** Progress → Health: 7 / 30-day trends of the daily Apple Health summaries. */
import * as React from "react";
import Link from "next/link";
import { Bar, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardTitle, Segmented } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import { cn } from "@/lib/cn";
import { HEALTH_METRICS, healthAverage, healthDisplay, healthWindow, type HealthMetric } from "@/lib/progress/health";
import { C, ChartBox, TooltipCard, axisProps, barCursor, cursorProps, gridProps, keyToMs, tickDate } from "@/features/progress/chart-kit";
import { useChartAnimation } from "@/features/progress/data";
import { Delta, NoData } from "@/features/progress/bits";
import { LoadingBlock } from "@/features/progress/strength-tab";
import { fmtHealth, healthMeta, useHealthDaily } from "./data";

type Span = "7" | "30";

export function HealthTab() {
  const today = useToday();
  const rows = useHealthDaily();
  const animate = useChartAnimation();
  const [span, setSpan] = React.useState<Span>("7");
  const [metric, setMetric] = React.useState<HealthMetric>("steps");
  if (!rows) return <LoadingBlock />;

  const days = Number(span);
  const prevEnd = addDays(today, -days);
  const latest = rows[rows.length - 1]?.dateKey;
  const meta = healthMeta(metric);
  const series = healthWindow(rows, metric, today, days).map((d) => ({
    ...d, x: keyToMs(d.dateKey), y: d.value === null ? null : healthDisplay(metric, d.value),
  }));
  const hasSeries = series.some((d) => d.y !== null);
  const domain: [number, number] = [series[0].x - 43_200_000, series[series.length - 1].x + 43_200_000];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented size="sm" value={span} onChange={setSpan} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }]} />
        <p className="text-xs text-muted">
          From Apple Health{latest ? ` · latest ${formatDateKey(latest, { day: "numeric", month: "short" })}` : ""} ·{" "}
          <Link href="/profile/settings#health" className="font-semibold text-peach underline-offset-2 hover:underline">Set up</Link>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {HEALTH_METRICS.map((m) => {
          const cur = healthAverage(healthWindow(rows, m.key, today, days));
          const prev = healthAverage(healthWindow(rows, m.key, prevEnd, days));
          const delta = cur.value !== null && prev.value !== null ? healthDisplay(m.key, cur.value) - healthDisplay(m.key, prev.value) : null;
          const on = metric === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              aria-pressed={on}
              className={cn("min-w-0 rounded-2xl border p-3 text-left transition-colors", on ? "border-peach/50 bg-elevated" : "border-line/60 bg-surface/60 hover:border-line")}
            >
              <div className="text-xs text-muted">{m.short} <span className="text-muted/70">· avg</span></div>
              <div className="tnum mt-1 truncate text-xl font-bold tracking-tight text-ink">{fmtHealth(m.key, cur.value)}</div>
              <div className="mt-0.5 truncate text-[11px]">
                {cur.days === 0 ? <span className="text-muted">No data</span> : (
                  <Delta value={delta} unit={m.key === "sleepMin" ? "h" : m.unit || undefined} decimals={m.key === "sleepMin" ? 1 : 0} invert={m.lowerIsBetter} none={`${cur.days} of ${days} days`} />
                )}
              </div>
            </button>
          );
        })}
      </div>

      <Card className="min-w-0">
        <CardTitle action={<span className="tnum text-xs text-muted">{healthAverage(series).days}/{days} days</span>}>{meta.label}</CardTitle>
        {!hasSeries ? (
          <NoData>No {meta.label.toLowerCase()} in the last {days} days</NoData>
        ) : (
          <ChartBox height={230} label={`${meta.label}, last ${days} days`}>
            <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
              <YAxis {...axisProps} width={40} domain={metric === "steps" || metric === "sleepMin" ? [0, "auto"] : ["dataMin - 3", "dataMax + 3"]} allowDecimals={metric === "sleepMin"} tickFormatter={(v: number) => (metric === "steps" && v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10))} />
              <Tooltip
                cursor={metric === "steps" ? barCursor : cursorProps}
                content={({ active, payload }) => {
                  const d = active ? (payload?.[0]?.payload as (typeof series)[number] | undefined) : undefined;
                  if (!d) return null;
                  return <TooltipCard title={formatDateKey(d.dateKey)} rows={[{ label: meta.short, value: d.value === null ? "no data" : fmtHealth(metric, d.value), color: C.c1 }]} />;
                }}
              />
              {metric === "steps" ? (
                <Bar dataKey="y" fill={C.c1} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={animate} />
              ) : (
                <Line type="monotone" dataKey="y" stroke={C.c1} strokeWidth={2.5} connectNulls dot={{ r: 3, fill: C.c1, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={animate} />
              )}
            </ComposedChart>
          </ChartBox>
        )}
      </Card>
    </div>
  );
}
