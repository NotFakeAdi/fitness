"use client";
import * as React from "react";
import { Button, Field, NumberInput, Sheet, toast } from "@/components/ui";
import { updateSettings, useSettings } from "@/lib/settings";
import type { NutritionTargets } from "@/lib/types";
import { MACRO_LABEL, MACRO_UNIT } from "@/lib/food/foods";
import { MACRO_KEYS } from "@/lib/food/totals";
import { useOpenReset } from "./log-food-sheet";

const EMPTY: NutritionTargets = { calories: null, protein: null, carbs: null, fat: null, fiber: null };

export const hasTargets = (t: NutritionTargets | undefined | null) => !!t && MACRO_KEYS.some((k) => t[k] !== null);

/** Edit settings.nutritionTargets. Every field optional; blank = not set. No default numbers. */
export function TargetsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const settings = useSettings();
  const [t, setT] = useOpenReset<NutritionTargets>(open, () => ({ ...EMPTY, ...(settings?.nutritionTargets ?? {}) }));
  const bad = MACRO_KEYS.some((k) => t[k] !== null && !(t[k]! > 0));
  const macroKcal = t.protein !== null && t.carbs !== null && t.fat !== null ? t.protein * 4 + t.carbs * 4 + t.fat * 9 : null;

  const save = async () => {
    if (bad) return;
    const before = settings?.nutritionTargets ?? EMPTY;
    await updateSettings({ nutritionTargets: t });
    toast.success("Targets saved", { action: { label: "Undo", onClick: () => void updateSettings({ nutritionTargets: before }) } });
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Daily targets"
      description="Set only the ones you track. Blank means no target; progress shows only for targets you set."
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setT(EMPTY)}>Clear all</Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={bad || !settings}>Save</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MACRO_KEYS.map((k, i) => (
            <Field key={k} label={MACRO_LABEL[k]} hint={MACRO_UNIT[k]} className={k === "calories" ? "col-span-2 sm:col-span-1" : undefined}>
              <NumberInput autoFocus={i === 0} value={t[k]} placeholder="not set" onValue={(v) => setT((p) => ({ ...p, [k]: v }))} />
            </Field>
          ))}
        </div>
        {bad && <p className="text-xs text-bad">Targets must be more than 0, or blank.</p>}
        {macroKcal !== null && (
          <p className="text-xs text-muted">
            Protein, carbs and fat add up to about <span className="tnum text-ink">{Math.round(macroKcal)}</span> kcal
            {t.calories !== null && <> against a calorie target of <span className="tnum text-ink">{Math.round(t.calories)}</span></>}.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
