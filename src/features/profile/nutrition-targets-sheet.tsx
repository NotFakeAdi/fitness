"use client";
import { Button, Field, Sheet } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { fmtNum } from "@/lib/units";
import type { NutritionTargets } from "@/lib/types";
import { cn } from "@/lib/cn";
import { patchGroup } from "./save";
import { LiveNumberInput } from "./live-inputs";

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
 * Inline editor for settings.nutritionTargets. Every field is optional,
 * starts empty and saves as you type. Clearing a field sets it back to "not set".
 */
export function NutritionTargetsFields({ className }: { className?: string }) {
  const s = useSettings();
  if (!s) return null;
  const t = s.nutritionTargets;
  const macroKcal =
    t.protein !== null && t.carbs !== null && t.fat !== null ? t.protein * 4 + t.carbs * 4 + t.fat * 9 : null;

  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {NUTRIENT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.unit} className={f.key === "calories" ? "col-span-2 sm:col-span-1" : undefined}>
            <LiveNumberInput
              value={t[f.key]}
              decimals={f.decimals}
              placeholder="Not set"
              aria-label={`${f.label} target per day, ${f.unit}`}
              onSave={(v) => patchGroup("nutritionTargets", { [f.key]: v })}
            />
          </Field>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        Daily targets. Leave any field empty if you don&apos;t track it.
        {macroKcal !== null && (
          <>
            {" "}Protein, carbs and fat add up to <span className="tnum text-ink">{fmtNum(macroKcal, 0)} kcal</span>
            {t.calories !== null && Math.abs(macroKcal - t.calories) > 50 && <span className="text-warn"> (calorie target is {fmtNum(t.calories, 0)})</span>}.
          </>
        )}
      </p>
      {hasAnyTarget(t) && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 -ml-3"
          onClick={() => patchGroup("nutritionTargets", { calories: null, protein: null, carbs: null, fat: null, fiber: null })}
        >
          Clear all targets
        </Button>
      )}
    </div>
  );
}

/** Sheet wrapper around the editor, used on the profile page. */
export function NutritionTargetsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Nutrition targets"
      description="Changes save as you type."
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <NutritionTargetsFields className="pt-2" />
    </Sheet>
  );
}

/** Compact read-only grid of the targets. */
export function NutritionTargetsSummary({ targets, className }: { targets: NutritionTargets; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5", className)}>
      {NUTRIENT_FIELDS.map((f) => {
        const v = targets[f.key];
        return (
          <div key={f.key} className="min-w-0">
            <dt className="text-xs text-muted">{f.label}</dt>
            <dd className={cn("mt-0.5 truncate", v === null ? "text-sm text-muted/70" : "tnum text-lg font-bold text-ink")}>
              {v === null ? "Not set" : (
                <>
                  {fmtNum(v, f.decimals ? 1 : 0)}
                  <span className="ml-1 text-xs font-medium text-muted">{f.unit}</span>
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
