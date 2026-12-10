"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import type { HealthDaily } from "@/lib/types";
import { HEALTH_METRICS, healthDisplay, type HealthMetric } from "@/lib/progress/health";
import { fmtNum } from "@/lib/units";

/** Daily Apple Health summaries, oldest first, soft-deleted rows dropped. */
export function useHealthDaily(): HealthDaily[] | undefined {
  return useLiveQuery(async () => (await getDb().healthDaily.toArray()).filter((r) => !r.deletedAt).sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0)), []);
}

export const healthMeta = (k: HealthMetric) => HEALTH_METRICS.find((m) => m.key === k)!;

/** "8,234" · "7 h 15 min" · "58 bpm" · "47 ms". */
export function fmtHealth(metric: HealthMetric, v: number | null | undefined, opts: { unit?: boolean } = {}): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  if (metric === "sleepMin") {
    const h = Math.floor(v / 60), m = Math.round(v % 60);
    if (opts.unit === false) return fmtNum(healthDisplay(metric, v), 1);
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  }
  const meta = healthMeta(metric);
  const n = fmtNum(v, meta.decimals);
  return opts.unit === false || !meta.unit ? n : `${n} ${meta.unit}`;
}
