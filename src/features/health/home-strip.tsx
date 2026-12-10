"use client";
/** Home: a compact strip of today's Apple Health numbers. Renders nothing without recent data. */
import * as React from "react";
import Link from "next/link";
import { Activity, BedDouble, HeartPulse, Footprints } from "lucide-react";
import { useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import { cn } from "@/lib/cn";
import { recentHealth, type HealthMetric } from "@/lib/progress/health";
import { fmtHealth, useHealthDaily } from "./data";

const TILES: { key: HealthMetric; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "steps", label: "Steps", icon: Footprints },
  { key: "sleepMin", label: "Sleep", icon: BedDouble },
  { key: "restingHr", label: "Resting HR", icon: HeartPulse },
  { key: "hrvMs", label: "HRV", icon: Activity },
];

export function HealthTodayStrip({ className }: { className?: string }) {
  const today = useToday();
  const rows = useHealthDaily();
  const recent = React.useMemo(() => (rows ? recentHealth(rows, today, 3) : null), [rows, today]);
  if (!recent?.any) return null;

  const when = (d: string) => (d === today ? null : d === addDays(today, -1) ? "Yesterday" : formatDateKey(d, { weekday: "short" }));

  return (
    <section aria-label="Apple Health today" className={cn("rounded-2xl border border-line/70 bg-surface/60 p-3", className)}>
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Today · Apple Health</h2>
        <Link href="/progress?tab=health" className="text-xs text-muted hover:text-ink">Trends</Link>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TILES.map((t) => {
          const v = recent.values[t.key];
          const sub = v ? when(v.dateKey) : null;
          return (
            <div key={t.key} className="min-w-0 rounded-xl bg-bg/40 px-3 py-2.5">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <t.icon className="h-3.5 w-3.5 text-peach" aria-hidden />
                {t.label}
              </dt>
              <dd className="tnum mt-0.5 truncate text-lg font-bold tracking-tight text-ink">
                {fmtHealth(t.key, v?.value ?? null)}
                {sub && <span className="ml-1.5 align-middle text-[11px] font-medium text-muted">{sub}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
