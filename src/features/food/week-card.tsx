"use client";
import * as React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { Card, CardTitle, Skeleton } from "@/components/ui";
import type { DateKey, NutritionTargets } from "@/lib/types";
import { formatDateKey } from "@/lib/time";
import { fmtNum } from "@/lib/units";
import { weekSummary } from "@/lib/food/diary";
import { fmtMacro, MACRO_LABEL } from "@/lib/food/foods";
import { MACRO_KEYS } from "@/lib/food/totals";
import { UnknownNote } from "./parts";
import { useWeekEntries } from "./hooks";

/** Last 7 days ending at `endKey`: calories per day, logging completeness, and averages of logged days. */
export function WeekCard({ endKey, today, targets, onPickDay, className }: {
  endKey: DateKey; today: DateKey; targets: NutritionTargets | undefined; onPickDay: (k: DateKey) => void; className?: string;
}) {
  const entries = useWeekEntries(endKey);
  const w = React.useMemo(() => (entries ? weekSummary(entries, endKey) : null), [entries, endKey]);
  const target = targets?.calories ?? null;

  if (!w) return <Card className={className}><Skeleton className="h-40" /></Card>;
  const max = Math.max(1, target ?? 0, ...w.days.map((d) => d.totals.calories ?? 0));
  const logged = w.days.filter((d) => d.count > 0);

  return (
    <Card className={className}>
      <CardTitle action={<span className="text-xs font-semibold text-muted"><span className="tnum text-ink">{w.daysLogged}</span>/7 days</span>}>
        Last 7 days
      </CardTitle>

      <div className="relative flex h-28 items-end gap-1.5 sm:gap-2.5" role="list" aria-label="Calories per day">
        {target !== null && (
          <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-peach/60" style={{ bottom: `${(target / max) * 100}%` }}>
            <span className="absolute -top-4 right-0 text-[10px] text-peach/80 tnum">{fmtNum(target, 0)}</span>
          </div>
        )}
        {w.days.map((d, i) => {
          const v = d.totals.calories;
          const h = v ? (v / max) * 100 : 0;
          const isSel = d.dateKey === endKey;
          return (
            <button
              key={d.dateKey}
              role="listitem"
              type="button"
              onClick={() => onPickDay(d.dateKey)}
              aria-label={`${formatDateKey(d.dateKey)}: ${d.count ? `${fmtNum(v, 0)} kcal, ${d.count} entries` : "nothing logged"}`}
              className="group flex h-full min-w-0 flex-1 items-end justify-center"
            >
              {d.count > 0 ? (
                <motion.div
                  className={cn("w-full max-w-9 rounded-t-lg rounded-b-sm", isSel ? "bg-peach" : "bg-rose/70 group-hover:bg-rose")}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(h, 3)}%` }}
                  transition={{ type: "spring", stiffness: 140, damping: 22, delay: i * 0.03 }}
                />
              ) : (
                <div className="h-1 w-full max-w-9 rounded-full bg-line/70" />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5 sm:gap-2.5" aria-hidden>
        {w.days.map((d) => (
          <span key={d.dateKey} className={cn("flex-1 text-center text-[10px] font-semibold uppercase", d.dateKey === today ? "text-peach" : d.dateKey === endKey ? "text-ink" : "text-muted")}>
            {formatDateKey(d.dateKey, { weekday: "narrow" })}
          </span>
        ))}
      </div>

      <div className="mt-4 flex items-baseline justify-between border-t border-line/60 pt-3 text-[11px] text-muted">
        <span className="font-semibold uppercase tracking-wide">Daily avg</span>
        <span><span className="tnum text-ink">{fmtNum(w.total.totals.calories, 0)}</span> kcal total</span>
      </div>
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {MACRO_KEYS.map((k) => {
          const known = logged.filter((d) => d.totals[k] !== null);
          const avg = known.length ? known.reduce((a, d) => a + (d.totals[k] ?? 0), 0) / known.length : null;
          return (
            <div key={k} className="min-w-0 text-center">
              <div className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted">{k === "calories" ? "kcal" : MACRO_LABEL[k]}</div>
              <div className={cn("tnum text-sm font-bold", avg === null ? "text-muted/60" : "text-ink")}>{fmtMacro(k, avg)}</div>
              <UnknownNote n={w.total.unknown[k]} className="block truncate text-[10px]" />
            </div>
          );
        })}
      </div>
    </Card>
  );
}
