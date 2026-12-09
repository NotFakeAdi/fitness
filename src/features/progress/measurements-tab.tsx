"use client";
import * as React from "react";
import { CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { MoreHorizontal, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import { Button, Card, CardTitle, EmptyState, Input, Menu, toast } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { MeasurementEntry } from "@/lib/types";
import { cn } from "@/lib/cn";
import { inRange } from "@/lib/progress/range";
import { useChartAnimation, useMeasurements } from "./data";
import { C, ChartBox, TooltipCard, axisProps, cursorProps, gridProps, keyToMs, tickDate, tooltipFrom } from "./chart-kit";
import { RangeBar, useRange } from "./range-bar";
import { MeasurementSheet, addMeasurementSite } from "./sheets";
import { softDelete } from "./write";
import { capitalize, cmTo, fmtLen, fmtNum, lengthUnitOf, signed } from "./format";
import { Delta, NoData } from "./bits";
import { PhotosSection } from "./photos";
import { LoadingBlock } from "./strength-tab";

export function MeasurementsTab() {
  const s = useSettings();
  const lu = lengthUnitOf(s);
  const entries = useMeasurements();
  const animate = useChartAnimation();
  const { resolve, compare } = useRange();
  const [site, setSite] = React.useState<string | null>(null);
  const [sheet, setSheet] = React.useState<{ open: boolean; entry: MeasurementEntry | null; site?: string }>({ open: false, entry: null });
  const [newSite, setNewSite] = React.useState("");

  const earliest = entries?.[0]?.dateKey ?? null;
  const { range, prev } = resolve(earliest);

  const bySite = React.useMemo(() => {
    const m = new Map<string, MeasurementEntry[]>();
    for (const e of entries ?? []) m.set(e.site, [...(m.get(e.site) ?? []), e]);
    return m;
  }, [entries]);

  if (!entries || !s) return <LoadingBlock />;

  const sites = [...new Set([...s.measurementSites, ...bySite.keys()])];
  const active = site && sites.includes(site) ? site : (sites.find((x) => bySite.has(x)) ?? sites[0] ?? null);
  const hist = active ? bySite.get(active) ?? [] : [];
  const histIn = hist.filter((e) => inRange(e.dateKey, range));
  const lastIn = histIn[histIn.length - 1];
  const lastPrev = hist.filter((e) => inRange(e.dateKey, prev)).pop();
  const data = histIn.map((e) => ({ x: keyToMs(e.dateKey), dateKey: e.dateKey, v: cmTo(e.valueCm, lu), note: e.note }));
  const domain: [number, number] | undefined = data.length ? [data[0].x - 86_400_000 * 2, data[data.length - 1].x + 86_400_000 * 2] : undefined;

  const addSite = async () => {
    const added = await addMeasurementSite(newSite);
    if (added) { setNewSite(""); setSite(added); toast.success(`Added “${added}”`); }
  };

  return (
    <div className="space-y-5">
      <RangeBar earliest={earliest} />
      <Card>
        <CardTitle action={<Button size="sm" onClick={() => setSheet({ open: true, entry: null })}><Plus className="h-4 w-4" /> Log</Button>}>Sites ({lu})</CardTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {sites.map((x) => {
            const h = bySite.get(x) ?? [];
            const last = h[h.length - 1];
            const before = h[h.length - 2];
            const first = h[0];
            return (
              <button
                key={x}
                type="button"
                onClick={() => setSite(x)}
                aria-pressed={active === x}
                className={cn("min-w-0 rounded-xl border p-3 text-left transition-colors", active === x ? "border-peach/60 bg-peach/10" : "border-line/70 bg-bg/30 hover:border-muted/60")}
              >
                <div className="truncate text-xs font-semibold capitalize text-muted">{x}</div>
                {last ? (
                  <>
                    <div className="tnum mt-1 text-lg font-bold text-ink">{fmtLen(last.valueCm, lu)}</div>
                    <div className="truncate text-[11px] text-muted">
                      {before ? <>{signed(cmTo(last.valueCm - before.valueCm, lu), 1)} vs prev.</> : "First entry"}
                      {h.length > 2 && <> · {signed(cmTo(last.valueCm - first.valueCm, lu), 1)} total</>}
                    </div>
                  </>
                ) : (
                  <div className="mt-1 text-sm text-muted/80">Not measured yet</div>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex max-w-sm gap-2">
          <Input value={newSite} onChange={(e) => setNewSite(e.target.value)} placeholder="Add a site, e.g. hips" className="h-10" aria-label="New measurement site" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addSite(); } }} />
          <Button variant="secondary" onClick={addSite} disabled={!newSite.trim()}><Plus className="h-4 w-4" /> Add</Button>
        </div>
      </Card>

      {active && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardTitle action={<Button size="sm" variant="secondary" onClick={() => setSheet({ open: true, entry: null, site: active })}><Plus className="h-4 w-4" /> {capitalize(active)}</Button>}>
              {capitalize(active)} ({lu})
            </CardTitle>
            {hist.length === 0 ? (
              <EmptyState icon={<Ruler className="h-8 w-8" />} title={`No ${active} measurements yet`} body="Measure at the same spot, relaxed, same time of day." />
            ) : data.length === 0 ? (
              <NoData>No {active} measurements in this range.</NoData>
            ) : (
              <>
                {compare && (
                  <p className="mb-2 text-xs text-muted">
                    Latest in range {fmtLen(lastIn?.valueCm, lu)} ·{" "}
                    <Delta value={lastIn && lastPrev ? cmTo(lastIn.valueCm - lastPrev.valueCm, lu) : null} unit={lu} neutral none="no entry in the previous period" />
                  </p>
                )}
                <ChartBox height={240} label={`${active} measurements`}>
                  <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="x" type="number" scale="time" domain={domain} tickFormatter={tickDate} {...axisProps} minTickGap={24} />
                    <YAxis {...axisProps} width={44} domain={["dataMin - 1", "dataMax + 1"]} tickFormatter={(v: number) => fmtNum(v, 1)} />
                    <Tooltip cursor={cursorProps} content={tooltipFrom<(typeof data)[number]>((d) => (
                      <TooltipCard title={formatDateKey(d.dateKey)} rows={[{ label: capitalize(active), value: `${fmtNum(d.v, 1)} ${lu}`, color: C.c2 }]} foot={d.note || undefined} />
                    ))} />
                    <Line type="monotone" dataKey="v" stroke={C.c2} strokeWidth={2.5} dot={{ r: 3.5, fill: C.c2, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={animate} />
                  </ComposedChart>
                </ChartBox>
              </>
            )}
          </Card>
          <Card>
            <CardTitle>History</CardTitle>
            {hist.length === 0 ? (
              <p className="text-sm text-muted">Nothing logged for {active}.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-line/50 overflow-y-auto pr-1">
                {[...hist].reverse().map((e, i, arr) => {
                  const older = arr[i + 1];
                  return (
                    <li key={e.id} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-ink">{formatDateKey(e.dateKey, { day: "numeric", month: "short", year: "numeric" })}</p>
                        <p className="truncate text-[11px] text-muted">{older ? `${signed(cmTo(e.valueCm - older.valueCm, lu), 1)} ${lu} vs previous` : "first entry"}{e.note ? ` · ${e.note}` : ""}</p>
                      </div>
                      <span className="tnum font-semibold text-ink">{fmtLen(e.valueCm, lu)}</span>
                      <Menu
                        trigger={<Button variant="ghost" size="icon" aria-label="Measurement actions"><MoreHorizontal className="h-4 w-4" /></Button>}
                        items={[
                          { label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: () => setSheet({ open: true, entry: e }) },
                          { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void softDelete("measurements", e.id, "Measurement") },
                        ]}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}

      <PhotosSection />
      <MeasurementSheet open={sheet.open} onOpenChange={(v) => setSheet((p) => ({ ...p, open: v }))} entry={sheet.entry} defaultSite={sheet.site} />
    </div>
  );
}
