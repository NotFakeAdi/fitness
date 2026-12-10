"use client";
import * as React from "react";
import { Button, Sheet, toast } from "@/components/ui";
import { getSettings, updateSettings, useSettings, useToday } from "@/lib/settings";
import { activityFromTrainingDays, trainingDaysPerWeek, weightDrifted } from "@/lib/nutrition/calculator";
import { fmtWeight } from "@/lib/units";
import { useActiveProgram, useLatestBodyweight } from "@/features/profile/hooks";
import { AdjustFields, AdjustSection, BodyFields, GoalFields, ResultPanel } from "./calculator-form";
import { formFromSettings, formResult, logWeightIfNew, savePlan, type PlanForm } from "./plan";

function SectionHead({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">{children}</h3>;
}

/**
 * Targets calculator and manual editor. Prefilled from settings and the latest weigh-in;
 * recalculates live; saves body stats, goal, calculator inputs and targets together.
 */
export function TargetsCalculatorSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const settings = useSettings();
  const latest = useLatestBodyweight();
  const program = useActiveProgram();
  const today = useToday();
  const ready = !!settings && latest !== undefined && program !== undefined;

  const [f, setF] = React.useState<PlanForm | null>(null);
  const [adjust, setAdjust] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  // (Re)build the form each time the sheet opens, once the data has loaded.
  const [seededFor, setSeededFor] = React.useState(false);
  if (!open && seededFor) setSeededFor(false);
  if (open && ready && !seededFor) {
    setSeededFor(true);
    const days = program ? trainingDaysPerWeek(program.days.filter((d) => d.kind === "lift").length, program.days.length) : null;
    const form = formFromSettings(settings, latest?.weightKg ?? null, days !== null ? activityFromTrainingDays(days) : undefined);
    setF(form);
    setAdjust(Object.keys(form.manual).length > 0);
  }

  const setForm: React.Dispatch<React.SetStateAction<PlanForm>> = React.useCallback(
    (u) => setF((p) => (p ? (typeof u === "function" ? u(p) : u) : p)),
    [],
  );
  const unit = settings?.weightUnit ?? "kg";
  const { result, problem } = f ? formResult(f, today) : { result: null, problem: null };
  const basis = settings?.goals.plan?.basisWeightKg ?? null;
  const drifted = !!latest && weightDrifted(basis, latest.weightKg);

  const save = async () => {
    if (!f) return;
    setSaving(true);
    try {
      const before = await getSettings();
      await savePlan(f, result);
      if (result && f.weightKg !== null) await logWeightIfNew(f.weightKg, today);
      toast.success("Targets saved", {
        action: { label: "Undo", onClick: () => void updateSettings({ profile: before.profile, goals: before.goals, nutritionTargets: before.nutritionTargets }) },
      });
      onOpenChange(false);
    } catch (e) {
      toast.error("Could not save", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Daily targets"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={!f || saving}>Save</Button>
        </>
      }
    >
      {!f ? (
        <div className="h-64" />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-6 pt-1">
          {drifted && latest && basis !== null && (
            <p className="rounded-xl bg-peach/10 px-3 py-2 text-xs text-ink">
              Using your latest weigh-in, <span className="tnum font-semibold">{fmtWeight(latest.weightKg, unit, 1)}</span>
              <span className="text-muted"> (was {fmtWeight(basis, unit, 1)})</span>
            </p>
          )}
          <section>
            <SectionHead>You</SectionHead>
            <BodyFields f={f} set={setForm} unit={unit} today={today} />
          </section>
          <section>
            <SectionHead>Goal</SectionHead>
            <GoalFields f={f} set={setForm} unit={unit} />
          </section>
          <section>
            <ResultPanel result={result} problem={problem} />
            <div className="mt-2">
              {result ? (
                <AdjustSection f={f} set={setForm} result={result} open={adjust} onOpenChange={setAdjust} />
              ) : (
                <div className="pt-2"><AdjustFields f={f} set={setForm} result={null} /></div>
              )}
            </div>
          </section>
          <button type="submit" hidden />
        </form>
      )}
    </Sheet>
  );
}
