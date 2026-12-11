"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { AnimatedNumber, Collapse, ProgressBar } from "@/components/ui";
import type { FoodEntry, NutritionTargets } from "@/lib/types";
import { fmtNum } from "@/lib/units";
import { fmtMacro, fmtMicro, MACRO_LABEL, parseMicroKey } from "@/lib/food/foods";
import { microsMissing, type NutrientSum } from "@/lib/food/totals";
import { UnknownNote } from "./parts";
import { hasTargets } from "./targets-sheet";

const MACROS = ["protein", "carbs", "fat"] as const;

export function NutritionSummary({ sum, entries, targets, onSetTargets, className }: {
  sum: NutrientSum; entries: FoodEntry[]; targets: NutritionTargets | undefined; onSetTargets: () => void; className?: string;
}) {
  const [microsOpen, setMicrosOpen] = React.useState(false);
  const kcal = sum.totals.calories;
  const kcalTarget = targets?.calories ?? null;
  const fiber = sum.totals.fiber;
  const fiberTarget = targets?.fiber ?? null;
  const micros = Object.entries(sum.totals.micros).sort(([a], [b]) => a.localeCompare(b));
  const missing = React.useMemo(() => microsMissing(entries), [entries]);

  return (
    <section aria-label="Daily nutrition" className={cn("rounded-2xl bg-surface p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">Energy logged</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            {kcal === null
              ? <span className="tnum text-[2.5rem] font-bold leading-tight text-muted" data-testid="total-calories">–</span>
              : <AnimatedNumber value={kcal} className="text-[2.5rem] font-bold leading-tight tracking-tight" testId="total-calories" />}
            <span className="text-xs text-muted">kcal</span>
          </div>
        </div>
        <button type="button" onClick={onSetTargets} className="-my-2 min-h-11 shrink-0 rounded-lg px-1 text-xs font-semibold text-lavender hover:bg-white/5">
          {hasTargets(targets) ? "Edit targets" : "Set targets"}
        </button>
      </div>
      {kcalTarget !== null && (
        <p className="mt-1 text-xs text-muted">
          <span className="tnum">{fmtNum(Math.abs(kcalTarget - (kcal ?? 0)), 0)}</span> kcal {(kcal ?? 0) > kcalTarget ? "over" : "left"} of <span className="tnum">{fmtNum(kcalTarget, 0)}</span>
        </p>
      )}
      <UnknownNote n={sum.unknown.calories} />
      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
        {MACROS.map((key) => {
          const value = sum.totals[key];
          const target = targets?.[key] ?? null;
          return (
            <div className="min-w-0" key={key}>
              <p className="text-xs text-muted">{MACRO_LABEL[key]}</p>
              <p className={cn("tnum mt-1 text-lg font-semibold leading-tight", key === "protein" && "text-lavender")}>
                <span data-testid={`total-${key}`}>{fmtMacro(key, value)}</span>{value !== null && " g"}
              </p>
              {target !== null && (
                <>
                  <p className="tnum mt-1 text-[11px] text-muted">Goal {fmtNum(target, 0)} g</p>
                  <ProgressBar className="mt-1 h-1" value={value ?? 0} max={target} />
                </>
              )}
              <UnknownNote n={sum.unknown[key]} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <p className="tnum text-xs text-muted">
          Fibre <span data-testid="total-fiber">{fmtMacro("fiber", fiber)}</span>{fiber !== null && " g"}
          {fiberTarget !== null && <> / {fmtNum(fiberTarget, 0)} g</>}
          <UnknownNote n={sum.unknown.fiber} className="ml-1.5" />
        </p>
        {micros.length > 0 && (
          <button type="button" onClick={() => setMicrosOpen((open) => !open)} className="flex min-h-10 items-center gap-1 rounded-lg px-1 text-xs font-semibold text-lavender hover:bg-white/5" aria-expanded={microsOpen}>
            Micros ({micros.length}) <ChevronDown className={cn("size-3.5 transition-transform", microsOpen && "rotate-180")} />
          </button>
        )}
      </div>
      <Collapse open={microsOpen && micros.length > 0}>
        <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {micros.map(([key, value]) => (
            <li key={key} className="flex items-baseline justify-between gap-2">
              <span className="truncate text-muted">{parseMicroKey(key).label}</span>
              <span className="shrink-0 text-right">
                <span className="tnum">{fmtMicro(key, value)}</span>
                {missing[key] > 0 && <span className="ml-1.5 text-[11px] text-warn">+ {missing[key]} unknown</span>}
              </span>
            </li>
          ))}
        </ul>
      </Collapse>
    </section>
  );
}
