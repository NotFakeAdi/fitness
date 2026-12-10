"use client";
import * as React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Collapse, Field, Label, NativeSelect, NumberInput, Segmented, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import {
  ACTIVITY, ACTIVITY_LEVELS, PACES, ageFromBirthDate, defaultProteinPerKg, inputProblem,
  type CalcResult, type Phase, type Sex, type TargetKey,
} from "@/lib/nutrition/calculator";
import type { WeightUnit } from "@/lib/types";
import { defaultRate, type PlanForm } from "./plan";

type SetForm = React.Dispatch<React.SetStateAction<PlanForm>>;
type Problem = ReturnType<typeof inputProblem>;

const unitSuffix = (unit: string) => (
  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
);

// ------------------------------------------------------------------ body

export function BodyFields({ f, set, unit, today }: { f: PlanForm; set: SetForm; unit: WeightUnit; today: string }) {
  const age = ageFromBirthDate(f.birthDate, today);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <Label>Sex</Label>
        <Segmented<Sex | "unset">
          className="w-full"
          value={f.sex ?? "unset"}
          onChange={(v) => set((p) => ({ ...p, sex: v === "unset" ? null : v }))}
          options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
        />
      </div>
      <Field label="Birth date" hint={age !== null ? `${age} y` : undefined} className="col-span-2 sm:col-span-1">
        <input
          type="date"
          className={cn(inputClass, "tnum")}
          value={f.birthDate ?? ""}
          max={today}
          min="1900-01-01"
          onChange={(e) => set((p) => ({ ...p, birthDate: e.target.value || null }))}
        />
      </Field>
      <Field label="Height">
        <div className="relative">
          <NumberInput value={f.heightCm} placeholder="175" className="pr-11" aria-label="Height in centimetres" onValue={(v) => set((p) => ({ ...p, heightCm: v }))} />
          {unitSuffix("cm")}
        </div>
      </Field>
      <Field label="Weight">
        <div className="relative">
          <NumberInput
            value={f.weightKg === null ? null : round(kgTo(f.weightKg, unit), 2)}
            placeholder={unit === "kg" ? "75" : "165"}
            className="pr-11"
            aria-label={`Weight in ${unit}`}
            onValue={(v) => set((p) => ({ ...p, weightKg: v === null ? null : toKg(v, unit) }))}
          />
          {unitSuffix(unit)}
        </div>
      </Field>
    </div>
  );
}

// ------------------------------------------------------------------ goal

const PHASES: { value: Phase; label: string }[] = [
  { value: "cut", label: "Cut" },
  { value: "maintain", label: "Maintain" },
  { value: "gain", label: "Gain" },
];

export function GoalFields({ f, set, unit }: { f: PlanForm; set: SetForm; unit: WeightUnit }) {
  const paces = f.phase === "maintain" ? [] : PACES[f.phase];
  const custom = paces.length > 0 && !paces.some((p) => p.pct === f.ratePct);
  const options = [
    ...paces.map((p) => ({ value: String(p.pct), label: p.label })),
    ...(custom ? [{ value: String(f.ratePct), label: `${fmtNum(f.ratePct, 2)}%` }] : []),
  ];
  const kgWeek = f.weightKg !== null && f.phase !== "maintain" ? (f.weightKg * f.ratePct) / 100 : null;
  const sign = f.phase === "cut" ? "−" : "+";

  return (
    <div className="space-y-3">
      <Field label="Activity" hint={ACTIVITY[f.activity].hint}>
        <NativeSelect value={f.activity} onChange={(e) => set((p) => ({ ...p, activity: e.target.value as PlanForm["activity"] }))}>
          {ACTIVITY_LEVELS.map((a) => <option key={a} value={a}>{ACTIVITY[a].label}</option>)}
        </NativeSelect>
      </Field>
      <div>
        <Label>Goal</Label>
        <Segmented<Phase>
          className="w-full"
          value={f.phase}
          options={PHASES}
          onChange={(phase) =>
            set((p) => ({
              ...p,
              phase,
              ratePct: phase === p.phase ? p.ratePct : defaultRate(phase),
              // Protein follows the phase default unless it was changed by hand.
              proteinPerKg: p.proteinPerKg === defaultProteinPerKg(p.phase) ? defaultProteinPerKg(phase) : p.proteinPerKg,
            }))
          }
        />
      </div>
      {options.length > 0 && (
        <div>
          <Label hint={`${sign}${fmtNum(f.ratePct, 2)}% bodyweight${kgWeek !== null ? ` · ${sign}${fmtNum(Math.abs(kgTo(kgWeek, unit)), 2)} ${unit}` : ""} / wk`}>Pace</Label>
          <Segmented
            className="w-full"
            size="sm"
            value={String(f.ratePct)}
            options={options}
            onChange={(v) => set((p) => ({ ...p, ratePct: Number(v) }))}
          />
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ result

const PROBLEM_TEXT: Record<Exclude<Problem, null>, string> = {
  sex: "Pick your sex to calculate.",
  age: "Add your birth date to calculate.",
  height: "Add your height in cm to calculate.",
  weight: "Add your weight to calculate.",
  bodyFat: "Body fat should be 3–60%.",
};

const MACRO_ROWS: { key: "protein" | "carbs" | "fat"; label: string }[] = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Carbs" },
  { key: "fat", label: "Fat" },
];

export function ResultPanel({ result, problem, className }: { result: CalcResult | null; problem: Problem; className?: string }) {
  if (!result) {
    return (
      <div className={cn("rounded-2xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted", className)}>
        {problem ? PROBLEM_TEXT[problem] : "Add your details to calculate."}
      </div>
    );
  }
  const delta = result.calories - result.tdee;
  return (
    <div className={cn("rounded-2xl border border-line/60 bg-elevated/40 p-4", className)} aria-live="polite">
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">Maintenance</p>
          <p className="mt-1 tnum text-2xl font-bold tracking-tight text-ink">{fmtNum(result.tdee, 0)}<span className="ml-1 text-sm font-normal text-muted">kcal</span></p>
          <p className="mt-0.5 tnum text-xs text-muted">BMR {fmtNum(result.bmr, 0)} × {result.activityFactor}</p>
        </div>
        <div className="min-w-0 border-l border-line/50 pl-4">
          <p className="text-xs font-medium text-muted">Target</p>
          <p className="mt-1 tnum text-2xl font-bold tracking-tight text-peach">{fmtNum(result.calories, 0)}<span className="ml-1 text-sm font-normal text-muted">kcal</span></p>
          <p className="mt-0.5 tnum text-xs text-muted">
            {Math.abs(delta) < 5 ? "At maintenance" : `${delta > 0 ? "+" : "−"}${fmtNum(Math.abs(delta), 0)} kcal/day`}
          </p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-4 gap-2 border-t border-line/50 pt-3">
        {MACRO_ROWS.map((m) => (
          <div key={m.key} className="min-w-0">
            <dt className="text-[11px] text-muted">{m.label}</dt>
            <dd className="tnum text-base font-semibold text-ink">{fmtNum(result[m.key].g, 0)}<span className="text-xs font-normal text-muted"> g</span></dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="text-[11px] text-muted">Fibre</dt>
          <dd className="tnum text-base font-semibold text-ink">{fmtNum(result.fiber, 0)}<span className="text-xs font-normal text-muted"> g</span></dd>
        </div>
      </dl>
      <p className="mt-2 tnum text-xs text-muted">Water ~{fmtNum(result.waterMl / 1000, 1)} L/day</p>
      {result.warnings.includes("floor") && !result.manual.includes("calories") && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-warn">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          Raised to the {fmtNum(result.floor, 0)} kcal minimum. Try a slower pace.
        </p>
      )}
      {result.warnings.includes("macros_over") && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-warn">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          Protein and fat already exceed the calories.
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ adjust

const TARGET_ROWS: { key: TargetKey; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
  { key: "fiber", label: "Fibre", unit: "g" },
];

const resultValue = (r: CalcResult, k: TargetKey) =>
  k === "calories" ? r.calories : k === "fiber" ? r.fiber : r[k].g;

/**
 * Macro settings and per-target manual values. Typing a target makes it manual;
 * the reset icon hands it back to the calculator.
 */
export function AdjustFields({ f, set, result }: { f: PlanForm; set: SetForm; result: CalcResult | null }) {
  const manualCount = Object.keys(f.manual).length;
  const setManual = (k: TargetKey, v: number | null) => set((p) => ({ ...p, manual: { ...p.manual, [k]: v } }));
  const clearManual = (k: TargetKey) =>
    set((p) => {
      const m = { ...p.manual };
      delete m[k];
      return { ...p, manual: m };
    });

  return (
    <div className="space-y-4">
      {result && (
        <div className="grid grid-cols-3 gap-3">
          <Field label="Protein" hint="g/kg">
            <NumberInput value={f.proteinPerKg} aria-label="Protein, grams per kg bodyweight" onValue={(v) => v !== null && set((p) => ({ ...p, proteinPerKg: v }))} />
          </Field>
          <Field label="Fat" hint="% kcal">
            <NumberInput value={f.fatPct} decimals={false} aria-label="Fat, percent of calories" onValue={(v) => v !== null && set((p) => ({ ...p, fatPct: v }))} />
          </Field>
          <Field label="Body fat" hint="%">
            <NumberInput value={f.bodyFatPct} placeholder="–" aria-label="Body fat percent (optional)" onValue={(v) => set((p) => ({ ...p, bodyFatPct: v }))} />
          </Field>
          {(f.proteinPerKg < 1.6 || f.proteinPerKg > 2.6 || f.fatPct < 15 || f.fatPct > 40) && (
            <p className="col-span-3 -mt-1 text-xs text-muted">Protein 1.6–2.6 g/kg, fat 15–40%. Values outside are capped.</p>
          )}
        </div>
      )}

      <div>
        <Label hint={manualCount > 0 && result ? (
          <button type="button" className="font-semibold text-peach hover:underline" onClick={() => set((p) => ({ ...p, manual: {} }))}>Reset all</button>
        ) : undefined}>
          {result ? "Targets" : "Targets (manual)"}
        </Label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TARGET_ROWS.map((t) => {
            const isManual = t.key in f.manual;
            const value = isManual ? f.manual[t.key] ?? null : result ? resultValue(result, t.key) : null;
            return (
              <div key={t.key} className={t.key === "calories" ? "col-span-2 sm:col-span-1" : undefined}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-muted">
                  <span>{t.label} <span className="text-muted/70">{t.unit}</span></span>
                  {isManual && result && (
                    <button
                      type="button"
                      onClick={() => clearManual(t.key)}
                      className="-my-2 -mr-1 flex min-h-8 items-center gap-1 rounded-md px-1 text-[11px] font-semibold text-peach hover:bg-white/5"
                      aria-label={`Use calculated ${t.label.toLowerCase()}`}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden /> Auto
                    </button>
                  )}
                </div>
                <NumberInput
                  value={value}
                  decimals={t.key !== "calories"}
                  placeholder="Not set"
                  aria-label={`${t.label} per day, ${t.unit}`}
                  className={cn(isManual && result && "border-peach/50")}
                  onValue={(v) => setManual(t.key, v)}
                  onBlur={() => { if (isManual && f.manual[t.key] == null && result) clearManual(t.key); }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** "Adjust" disclosure: a quiet toggle and the adjust fields beneath it. */
export function AdjustSection({ f, set, result, open, onOpenChange }: {
  f: PlanForm; set: SetForm; result: CalcResult | null; open: boolean; onOpenChange: (v: boolean) => void;
}) {
  const id = React.useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => onOpenChange(!open)}
        className="-ml-2 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-peach transition-colors hover:bg-white/5"
      >
        {open ? "Hide adjustments" : "Adjust"}
        {Object.keys(f.manual).length > 0 && !open && <span className="text-xs font-normal text-muted">· {Object.keys(f.manual).length} manual</span>}
      </button>
      <Collapse open={open}>
        <div id={id} className="pt-2">
          <AdjustFields f={f} set={set} result={result} />
        </div>
      </Collapse>
    </div>
  );
}
