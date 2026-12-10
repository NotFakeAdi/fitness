"use client";
import * as React from "react";
import { Trophy } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui";
import { formatDateKey } from "@/lib/time";
import type { LoadType } from "@/lib/types";
import type { personalRecords } from "@/lib/progress/strength";
import { fmtKg, fmtNum, kgTo } from "./format";

export function PrTable({ prs, unit, loadType }: { prs: ReturnType<typeof personalRecords>; unit: "kg" | "lb"; loadType: LoadType }) {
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
            <button type="button" className="mt-2 text-xs font-semibold text-peach hover:underline pointer-coarse:min-h-10" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show fewer" : `Show all ${prs.bestRepsAtWeight.length} weights`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

export function PrTile({ label, value, sub, date }: { label: string; value: string; sub?: string; date?: string }) {
  return (
    <div className="rounded-xl border border-line/60 bg-bg/30 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="tnum mt-1 text-lg font-bold text-ink">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
      {date && <div className="mt-0.5 text-[11px] text-muted/80">{formatDateKey(date)}</div>}
    </div>
  );
}
