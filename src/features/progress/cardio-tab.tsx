"use client";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, ReferenceArea, Tooltip, XAxis, YAxis } from "recharts";
import { HeartPulse, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { AnimatedNumber, Badge, Button, Card, CardTitle, EmptyState, Menu, ProgressBar, Stat } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { DEFAULT_TZ, formatDateKey, formatTime, weekStart } from "@/lib/time";
import type { CardioEntry } from "@/lib/types";
import { CARDIO_TYPES, minutesByType, weeklyCardio } from "@/lib/progress/cardio";
import { eachWeek, inRange, rangeDays } from "@/lib/progress/range";
import { useCardio, useChartAnimation, useSessions } from "./data";
import { ChartBox, Legend, SERIES, TooltipCard, axisProps, barCursor, gridProps, shortDate, tooltipFrom } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { CARDIO_LABEL, CardioSheet, LegDayHint } from "./sheets";
import { softDelete } from "./write";
import { distanceUnitOf, fmtMinutes, fmtNum, kmTo } from "./format";
import { Delta, NoData } from "./bits";
import { LoadingBlock } from "./strength-tab";

export const CARDIO_COLOR: Record<CardioEntry["type"], string> = Object.fromEntries(CARDIO_TYPES.map((t, i) => [t, SERIES[i % SERIES.length]])) as Record<CardioEntry["type"], string>;
const TYPICAL = { min: 180, max: 300 };

export function cardioDetail(e: CardioEntry, du: "km" | "mi") {
  const parts: string[] = [];
  if (e.distanceKm !== null) parts.push(`${fmtNum(kmTo(e.distanceKm, du), 2)} ${du}`);
  if (e.inclinePct !== null) parts.push(`${fmtNum(e.inclinePct, 1)}% incline`);
  if (e.speedKmh !== null) parts.push(`${fmtNum(kmTo(e.speedKmh, du), 1)} ${du === "km" ? "km/h" : "mph"}`);
  if (e.resistance !== null) parts.push(`level ${fmtNum(e.resistance, 1)}`);
  if (e.avgHr !== null) parts.push(`${e.avgHr} bpm`);
  return parts.join(" · ");
}

export function CardioTab({ editId, onEditHandled }: { editId?: string | null; onEditHandled?: () => void }) {
  const s = useSettings();
  const tz = s?.timezone ?? DEFAULT_TZ;
  const du = distanceUnitOf(s);
  const today = useToday();
  const entries = useCardio();
  const sessions = useSessions();
  const animate = useChartAnimation();
  const { resolve, compare } = useRange();
  const [sheet, setSheet] = React.useState<{ open: boolean; entry: CardioEntry | null }>({ open: false, entry: null });
  const [limit, setLimit] = React.useState(10);

  React.useEffect(() => {
    if (!editId || !entries) return;
    const e = entries.find((x) => x.id === editId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (e) setSheet({ open: true, entry: e });
    onEditHandled?.();
  }, [editId, entries, onEditHandled]);

  const earliest = entries?.[0]?.dateKey ?? null;
  const { range, prev } = resolve(earliest);
  if (!entries) return <LoadingBlock />;

  const thisWeek = weeklyCardio(entries).find((w) => w.weekStart === weekStart(today));
  const inR = entries.filter((e) => inRange(e.dateKey, range));
  const inPrev = entries.filter((e) => inRange(e.dateKey, prev));
  const weeks = Math.max(1, rangeDays(range) / 7);
  const perWeek = inR.reduce((a, e) => a + e.durationMin, 0) / weeks;
  const perWeekPrev = inPrev.length ? inPrev.reduce((a, e) => a + e.durationMin, 0) / weeks : null;
  const weekly = new Map(weeklyCardio(inR).map((w) => [w.weekStart, w]));
  const types = minutesByType(inR);
  const usedTypes = types.map((t) => t.type);
  const data = eachWeek(range).map((ws) => {
    const w = weekly.get(ws);
    const row: Record<string, number | string> = { ws, label: shortDate(ws), total: w?.minutes ?? 0, sessions: w?.sessions ?? 0 };
    for (const t of usedTypes) row[t] = w?.byType[t] ?? 0;
    return row;
  });
  const sessionName = (id: string | null) => (id ? sessions?.find((x) => x.id === id)?.name ?? null : null);
  const listed = [...inR].reverse();
  const weekMin = thisWeek?.minutes ?? 0;

  return (
    <div className="space-y-5">
      <RangeBar earliest={earliest} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="col-span-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <Stat label="This week (Mon–Sun)" value={<AnimatedNumber value={weekMin} />} unit="min" sub={`${fmtMinutes(weekMin)} · usually 3–5 h`} />
            <Button size="sm" onClick={() => setSheet({ open: true, entry: null })}><Plus className="h-4 w-4" /> Log cardio</Button>
          </div>
          <ProgressBar className="mt-3" value={weekMin} max={TYPICAL.max} tone={weekMin >= TYPICAL.min ? "good" : "accent"} />
          <div className="mt-1 flex justify-between text-[11px] text-muted"><span>0</span><span>3 h</span><span>5 h</span></div>
        </Card>
        <Card className="p-4">
          <Stat label="Average / week" value={fmtNum(perWeek, 0)} unit="min" sub={compare ? <Delta value={perWeekPrev !== null ? perWeek - perWeekPrev : null} unit="min" decimals={0} neutral none="No previous data" /> : `${fmtMinutes(perWeek)}`} />
        </Card>
        <Card className="p-4">
          <Stat label="Sessions in range" value={inR.length} sub={`${fmtMinutes(inR.reduce((a, e) => a + e.durationMin, 0))} total`} />
        </Card>
      </div>
      <LegDayHint />

      {entries.length === 0 ? (
        <EmptyState icon={<HeartPulse className="h-8 w-8" />} title="No cardio logged yet" body="Your usual is an easy incline walk or elliptical after lifting." action={<Button onClick={() => setSheet({ open: true, entry: null })}><Plus className="h-4 w-4" /> Log cardio</Button>} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardTitle>Weekly minutes</CardTitle>
            {inR.length === 0 ? <NoData>No cardio in this range.</NoData> : (
              <>
                <Legend className="mb-2" items={[...usedTypes.map((t) => ({ label: CARDIO_LABEL[t], color: CARDIO_COLOR[t], dot: true })), { label: "3–5 h band", color: "var(--line)" }]} />
                <ChartBox height={240} label="Weekly cardio minutes by type">
                  <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: -12 }}>
                    <CartesianGrid {...gridProps} />
                    <ReferenceArea y1={TYPICAL.min} y2={TYPICAL.max} fill="var(--peach)" fillOpacity={0.05} stroke="none" />
                    <XAxis dataKey="label" {...axisProps} minTickGap={12} />
                    <YAxis {...axisProps} width={40} />
                    <Tooltip cursor={barCursor} content={tooltipFrom<(typeof data)[number]>((d) => (
                      <TooltipCard
                        title={`Week of ${formatDateKey(String(d.ws), { day: "numeric", month: "short" })}`}
                        rows={Number(d.total) === 0 ? [{ label: "No cardio", value: "" }] : [
                          ...usedTypes.filter((t) => Number(d[t]) > 0).map((t) => ({ label: CARDIO_LABEL[t], value: `${d[t]} min`, color: CARDIO_COLOR[t] })),
                          { label: "Total", value: fmtMinutes(Number(d.total)) },
                        ]}
                      />
                    ))} />
                    {usedTypes.map((t, i) => (
                      <Bar key={t} dataKey={t} stackId="m" fill={CARDIO_COLOR[t]} maxBarSize={28} radius={i === usedTypes.length - 1 ? [6, 6, 0, 0] : 0} isAnimationActive={animate} />
                    ))}
                  </BarChart>
                </ChartBox>
              </>
            )}
          </Card>
          <Card>
            <CardTitle>By type</CardTitle>
            {types.length === 0 ? <p className="text-sm text-muted">No cardio in this range.</p> : (
              <ul className="space-y-3">
                {types.map((t) => (
                  <li key={t.type}>
                    <div className="mb-1 flex justify-between text-sm"><span className="text-ink">{CARDIO_LABEL[t.type]}</span><span className="tnum text-muted">{fmtMinutes(t.minutes)} · {t.sessions}×</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-bg/70"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(t.minutes / types[0].minutes) * 100}%`, background: CARDIO_COLOR[t.type] }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {entries.length > 0 && (
        <Card>
          <CardTitle>Sessions</CardTitle>
          {listed.length === 0 ? <NoData>No cardio in this range.</NoData> : (
            <ul className="divide-y divide-line/50">
              {listed.slice(0, limit).map((e) => {
                const detail = cardioDetail(e, du);
                const after = sessionName(e.sessionId);
                return (
                  <li key={e.id} className="flex items-center gap-3 py-2.5">
                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: CARDIO_COLOR[e.type] }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{CARDIO_LABEL[e.type]} <span className="font-normal text-muted">· {formatDateKey(e.dateKey)}{e.startedAt ? ` · ${formatTime(e.startedAt, tz)}` : ""}</span></p>
                      {(detail || after || e.notes) && <p className="truncate text-xs text-muted">{[detail, after ? `after ${after}` : "", e.notes].filter(Boolean).join(" · ")}</p>}
                    </div>
                    <Badge tone="neutral" className="tnum">{e.durationMin} min</Badge>
                    <Menu
                      trigger={<Button variant="ghost" size="icon" aria-label="Cardio actions"><MoreHorizontal className="h-4 w-4" /></Button>}
                      items={[
                        { label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: () => setSheet({ open: true, entry: e }) },
                        { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void softDelete("cardio", e.id, "Cardio") },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {listed.length > limit && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLimit((n) => n + 20)}>Show more ({listed.length - limit})</Button>}
        </Card>
      )}

      <CardioSheet open={sheet.open} onOpenChange={(v) => setSheet((p) => ({ ...p, open: v }))} entry={sheet.entry} />
    </div>
  );
}
