"use client";
import * as React from "react";
import { ChevronDown, Target } from "lucide-react";
import { cn } from "@/lib/cn";
import { AnimatedNumber, Card, Collapse, ProgressBar } from "@/components/ui";
import type { FoodEntry, NutritionTargets } from "@/lib/types";
import { fmtNum } from "@/lib/units";
import { fmtMacro, fmtMicro, MACRO_LABEL, parseMicroKey } from "@/lib/food/foods";
import { microsMissing, type MacroKey, type NutrientSum } from "@/lib/food/totals";
import { Ring, UnknownNote } from "./parts";
import { hasTargets } from "./targets-sheet";

const MACROS: MacroKey[] = ["protein", "carbs", "fat", "fiber"];

/** Daily totals. Progress is drawn only for targets the user has set. */
export function NutritionSummary({ sum, entries, targets, onSetTargets, className }: {
  sum: NutrientSum; entries: FoodEntry[]; targets: NutritionTargets | undefined; onSetTargets: () => void; className?: string;
}) {
  const [microsOpen, setMicrosOpen] = React.useState(false);
  const t = targets;
  const kcal = sum.totals.calories;
  const kcalTarget = t?.calories ?? null;
  const micros = Object.entries(sum.totals.micros).sort(([a], [b]) => a.localeCompare(b));
  const missing = React.useMemo(() => microsMissing(entries), [entries]);

  return (
    <Card className={cn("@container overflow-hidden", className)}>
      <div className="flex flex-col gap-5 @lg:flex-row @lg:items-center">
        <div className="flex items-center gap-4">
          {kcalTarget !== null ? (
            <Ring value={kcal ?? 0} max={kcalTarget} size={128} stroke={11}>
              <div>
                <AnimatedNumber value={kcal ?? 0} className="text-2xl font-bold tracking-tight" testId="total-calories" />
                <div className="text-[11px] text-muted">of <span className="tnum">{fmtNum(kcalTarget, 0)}</span> kcal</div>
              </div>
            </Ring>
          ) : (
            <div className="min-w-[7.5rem]">
              <div className="text-xs font-medium text-muted">Calories</div>
              <div className="mt-0.5 flex items-baseline gap-1">
                {kcal === null ? <span className="tnum text-4xl font-bold text-muted/60" data-testid="total-calories">–</span> : <AnimatedNumber value={kcal} className="text-4xl font-bold tracking-tight" testId="total-calories" />}
                <span className="text-sm text-muted">kcal</span>
              </div>
            </div>
          )}
          <div className="@lg:hidden">
            {kcalTarget !== null && kcal !== null && (
              <div className="text-sm">
                <span className="tnum font-semibold">{fmtNum(Math.abs(kcalTarget - kcal), 0)}</span>{" "}
                <span className="text-muted">{kcal <= kcalTarget ? "kcal left" : "kcal over"}</span>
              </div>
            )}
            <UnknownNote n={sum.unknown.calories} className="block" />
            <div className="mt-0.5 text-xs text-muted">{sum.count} {sum.count === 1 ? "entry" : "entries"}</div>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-x-5 gap-y-3.5">
          {MACROS.map((k) => {
            const v = sum.totals[k];
            const target = t?.[k] ?? null;
            return (
              <div key={k} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-muted">{MACRO_LABEL[k]}</span>
                  <span className="tnum min-w-0 truncate text-sm">
                    <span className={cn("font-semibold", v === null ? "text-muted/60" : "text-ink")} data-testid={`total-${k}`}>{fmtMacro(k, v)}</span>
                    {target !== null ? <span className="text-muted"> / {fmtNum(target, 0)} g</span> : v !== null && <span className="text-muted"> g</span>}
                  </span>
                </div>
                {target !== null && <ProgressBar className="mt-1.5 h-1.5" value={v ?? 0} max={target} tone={(v ?? 0) > target * 1.1 && k !== "protein" && k !== "fiber" ? "warn" : "accent"} />}
                <UnknownNote n={sum.unknown[k]} className="mt-0.5 block" />
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 text-xs text-muted">
        <span className="@max-lg:hidden">
          {sum.count} {sum.count === 1 ? "entry" : "entries"}
          {sum.unknown.calories > 0 && <> · <UnknownNote n={sum.unknown.calories} /> for calories</>}
          {kcalTarget !== null && kcal !== null && <> · <span className="tnum text-ink">{fmtNum(Math.abs(kcalTarget - kcal), 0)}</span> {kcal <= kcalTarget ? "kcal left" : "kcal over"}</>}
        </span>
        <div className="flex items-center gap-3">
          {micros.length > 0 && (
            <button type="button" onClick={() => setMicrosOpen((o) => !o)} className="flex items-center gap-1 font-semibold text-muted hover:text-ink pointer-coarse:min-h-10" aria-expanded={microsOpen}>
              Micros ({micros.length}) <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", microsOpen && "rotate-180")} />
            </button>
          )}
          <button type="button" onClick={onSetTargets} className="flex items-center gap-1 font-semibold text-peach hover:underline pointer-coarse:min-h-10">
            <Target className="h-3.5 w-3.5" /> {hasTargets(t) ? "Edit targets" : "Set targets"}
          </button>
        </div>
      </div>
      <Collapse open={microsOpen && micros.length > 0}>
        <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm @md:grid-cols-2">
          {micros.map(([k, v]) => (
            <li key={k} className="flex items-baseline justify-between gap-2">
              <span className="truncate text-muted">{parseMicroKey(k).label}</span>
              <span className="shrink-0 text-right">
                <span className="tnum">{fmtMicro(k, v)}</span>
                {missing[k] > 0 && <span className="ml-1.5 text-[11px] text-warn">+ {missing[k]} unknown</span>}
              </span>
            </li>
          ))}
        </ul>
      </Collapse>
    </Card>
  );
}
