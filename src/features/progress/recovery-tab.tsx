"use client";
import * as React from "react";
import { CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { BedDouble, Pencil, Plus } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState, Segmented } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import type { CheckIn } from "@/lib/types";
import { inRange } from "@/lib/progress/range";
import { CHECKIN_METRICS, checkInAverages, checkInFor, rollingCheckIn, type CheckInMetric } from "@/lib/progress/recovery";
import { useChartAnimation, useCheckins } from "./data";
import { C, ChartBox, Legend, TooltipCard, axisProps, cursorProps, gridProps, keyToMs, tickDate, tooltipFrom } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { CheckInSheet } from "./sheets";
import { fmtNum } from "./format";
import { Delta, NoData } from "./bits";
import { LoadingBlock } from "./strength-tab";

const metricMeta = (k: CheckInMetric) => CHECKIN_METRICS.find((m) => m.key === k)!;
const fmtMetric = (k: CheckInMetric, v: number | null) => (v === null ? "–" : `${fmtNum(v, 1)}${k === "sleepHours" ? " h" : "/5"}`);

export function CheckInSummary({ c }: { c: CheckIn }) {
  const parts = CHECKIN_METRICS.filter((m) => c[m.key] !== null).map((m) => `${m.label} ${fmtMetric(m.key, c[m.key])}`);
  return <span>{parts.length ? parts.join(" · ") : c.notes ? "Notes only" : "Empty"}</span>;
}

export function RecoveryTab({ openDate, onOpenHandled }: { openDate?: string | null; onOpenHandled?: () => void }) {
  const today = useToday();
  const checkins = useCheckins();
  const animate = useChartAnimation();
  const { resolve, compare } = useRange();
  const [sheet, setSheet] = React.useState<{ open: boolean; date?: string }>({ open: false });
  const [metric, setMetric] = React.useState<CheckInMetric>("sleepHours");
  const [limit, setLimit] = React.useState(10);

  React.useEffect(() => {
    if (!openDate) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSheet({ open: true, date: openDate });
    onOpenHandled?.();
  }, [openDate, onOpenHandled]);

  const earliest = checkins?.[0]?.dateKey ?? null;
  const { range, prev } = resolve(earliest);
  if (!checkins) return <LoadingBlock />;

  const todays = checkInFor(checkins, today);
  const last7 = checkInAverages(checkins, { start: addDays(today, -6), end: today });
  const cur = checkInAverages(checkins, range);
  const before = checkInAverages(checkins, prev);
  const series = rollingCheckIn(checkins, metric).filter((r) => inRange(r.dateKey, range)).map((r) => ({ ...r, x: keyToMs(r.dateKey) }));
  const meta = metricMeta(metric);
  const domain: [number, number] | undefined = series.length ? [series[0].x - 86_400_000, series[series.length - 1].x + 86_400_000] : undefined;
  const listed = checkins.filter((c) => inRange(c.dateKey, range)).reverse();

  return (
    <div className="space-y-5">
      <RangeBar earliest={earliest} />
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Today · {formatDateKey(today)}</p>
          <p className="mt-1 text-sm text-ink">{todays ? <CheckInSummary c={todays} /> : "No check-in yet today."}</p>
        </div>
        <Button onClick={() => setSheet({ open: true, date: today })} variant={todays ? "secondary" : "primary"}>
          {todays ? <><Pencil className="h-4 w-4" /> Edit check-in</> : <><Plus className="h-4 w-4" /> Check in</>}
        </Button>
      </Card>

      {checkins.length === 0 ? (
        <EmptyState icon={<BedDouble className="h-8 w-8" />} title="No check-ins yet" body="A 20-second daily check-in on sleep, energy, soreness and readiness shows how recovery tracks your training." />
      ) : (
        <>
          <Card>
            <CardTitle action={<span className="text-xs text-muted">{last7.days} of 7 days checked in</span>}>Last 7 days · averages</CardTitle>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {CHECKIN_METRICS.map((m) => (
                <div key={m.key} className="rounded-xl border border-line/60 bg-bg/30 p-3">
                  <div className="text-xs text-muted">{m.label}</div>
                  <div className="tnum mt-1 text-xl font-bold text-ink">{fmtMetric(m.key, last7.values[m.key])}</div>
                  <div className="text-[11px] text-muted">{last7.counts[m.key] ? `${last7.counts[m.key]} entr${last7.counts[m.key] === 1 ? "y" : "ies"}` : "not recorded"}</div>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="min-w-0 lg:col-span-2">
              <CardTitle>Trend</CardTitle>
              <div className="-mx-1 mb-3 max-w-full overflow-x-auto px-1 [scrollbar-width:none]">
                <Segmented size="sm" value={metric} onChange={setMetric} options={CHECKIN_METRICS.map((m) => ({ value: m.key, label: m.label }))} />
              </div>
              {series.filter((r) => r.value !== null).length === 0 ? (
                <NoData>No {meta.label.toLowerCase()} recorded in this range.</NoData>
              ) : (
                <>
                  <Legend className="mb-2" items={[{ label: "Daily", color: C.c3, dot: true }, { label: "7-day average", color: C.c1 }]} />
                  <ChartBox height={230} label={`${meta.label} trend`}>
                    <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                      <YAxis {...axisProps} width={36} domain={meta.scale ? [1, 5] : [0, "dataMax + 1"]} allowDecimals={!meta.scale} ticks={meta.scale ? [1, 2, 3, 4, 5] : undefined} />
                      <Tooltip cursor={cursorProps} content={tooltipFrom<(typeof series)[number]>((d) => (
                        <TooltipCard title={formatDateKey(d.dateKey)} rows={[
                          { label: meta.label, value: d.value === null ? "not recorded" : fmtMetric(metric, d.value), color: C.c3 },
                          { label: "7-day avg", value: fmtMetric(metric, d.avg), color: C.c1 },
                        ]} />
                      ))} />
                      <Line type="monotone" dataKey="avg" stroke={C.c1} strokeWidth={2.5} dot={false} connectNulls isAnimationActive={animate} />
                      <Line type="monotone" dataKey="value" stroke="none" dot={{ r: 3.5, fill: C.c3, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={animate} />
                    </ComposedChart>
                  </ChartBox>
                </>
              )}
            </Card>
            <Card>
              <CardTitle>Range averages</CardTitle>
              <p className="mb-3 text-xs text-muted">{cur.days} check-in day{cur.days === 1 ? "" : "s"} in range. Each average uses only days that recorded it.</p>
              <ul className="space-y-2.5">
                {CHECKIN_METRICS.map((m) => {
                  const v = cur.values[m.key], p = before.values[m.key];
                  return (
                    <li key={m.key} className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-muted">{m.label}</span>
                      <span className="text-right">
                        <span className="tnum font-semibold text-ink">{fmtMetric(m.key, v)}</span>
                        {compare && <span className="block text-[11px]"><Delta value={v !== null && p !== null ? v - p : null} invert={m.key === "soreness"} none="no previous data" /></span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>

          <Card>
            <CardTitle>Check-ins</CardTitle>
            {listed.length === 0 ? <NoData>No check-ins in this range.</NoData> : (
              <ul className="divide-y divide-line/50">
                {listed.slice(0, limit).map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{formatDateKey(c.dateKey)} {c.dateKey === today && <Badge tone="accent">Today</Badge>}</p>
                      <p className="text-xs text-muted"><CheckInSummary c={c} /></p>
                      {c.notes && <p className="truncate text-xs text-muted/80">“{c.notes}”</p>}
                    </div>
                    <Button variant="ghost" size="icon" aria-label={`Edit check-in for ${c.dateKey}`} onClick={() => setSheet({ open: true, date: c.dateKey })}><Pencil className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
            {listed.length > limit && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLimit((n) => n + 20)}>Show more ({listed.length - limit})</Button>}
          </Card>
        </>
      )}

      <CheckInSheet open={sheet.open} onOpenChange={(v) => setSheet((p) => ({ ...p, open: v }))} date={sheet.date} />
    </div>
  );
}
