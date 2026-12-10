"use client";
import * as React from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { fmtNum } from "@/lib/units";
import type { NutritionTargets } from "@/lib/types";
import { cn } from "@/lib/cn";
import { TargetsCalculatorSheet } from "@/features/nutrition/targets-sheet";

/** Display metadata for the daily targets. Values are stored in kcal and grams. */
export const NUTRIENT_FIELDS: { key: keyof NutritionTargets; label: string; unit: string; decimals: boolean }[] = [
  { key: "calories", label: "Calories", unit: "kcal", decimals: false },
  { key: "protein", label: "Protein", unit: "g", decimals: true },
  { key: "carbs", label: "Carbs", unit: "g", decimals: true },
  { key: "fat", label: "Fat", unit: "g", decimals: true },
  { key: "fiber", label: "Fibre", unit: "g", decimals: true },
];

export const hasAnyTarget = (t: NutritionTargets | undefined) =>
  !!t && NUTRIENT_FIELDS.some((f) => t[f.key] !== null);

/**
 * Settings section: the current targets and a button into the calculator sheet,
 * where they are calculated from body stats or typed by hand.
 */
export function NutritionTargetsFields({ className }: { className?: string }) {
  const s = useSettings();
  const [open, setOpen] = React.useState(false);
  if (!s) return null;
  const set = hasAnyTarget(s.nutritionTargets);
  return (
    <div className={className}>
      <NutritionTargetsSummary targets={s.nutritionTargets} />
      <Button variant="secondary" size="sm" className="mt-4" onClick={() => setOpen(true)}>
        <Calculator className="h-4 w-4" aria-hidden /> {set ? "Recalculate or edit" : "Calculate targets"}
      </Button>
      <TargetsCalculatorSheet open={open} onOpenChange={setOpen} />
    </div>
  );
}

/** The targets sheet used on the profile page. */
export { TargetsCalculatorSheet as NutritionTargetsSheet };

/** Compact read-only row of the targets: big numbers, small labels. */
export function NutritionTargetsSummary({ targets, className }: { targets: NutritionTargets; className?: string }) {
  if (!hasAnyTarget(targets)) return <p className={cn("text-sm text-muted", className)}>Not set</p>;
  return (
    <dl className={cn("grid grid-cols-5 gap-2 sm:gap-4", className)}>
      {NUTRIENT_FIELDS.map((f, i) => {
        const v = targets[f.key];
        return (
          <div key={f.key} className={cn("flex min-w-0 flex-col-reverse", i > 0 && "border-l border-line/40 pl-2 sm:pl-4")}>
            <dt className="mt-0.5 truncate text-[11px] text-muted sm:text-xs">
              {f.key === "calories" ? "kcal" : <>{f.label} <span className="max-sm:hidden">({f.unit})</span></>}
            </dt>
            <dd className={cn("tnum truncate text-lg font-bold leading-tight sm:text-2xl", v === null ? "text-muted/50" : "text-ink")}>
              {v === null ? "–" : fmtNum(v, f.decimals ? 1 : 0)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
