"use client";
import * as React from "react";
import { Calculator, Scale, X } from "lucide-react";
import { Button, toast } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { weightDrifted } from "@/lib/nutrition/calculator";
import { fmtWeight } from "@/lib/units";
import type { NutritionTargets } from "@/lib/types";
import { useLatestBodyweight } from "@/features/profile/hooks";
import { dismissTargetsPrompt, dismissWeightPrompt, recalcAtWeight } from "./plan";

const anyTarget = (t: NutritionTargets | undefined) => !!t && Object.values(t).some((v) => v !== null);

function PromptCard({ icon, title, children, onDismiss }: { icon: React.ReactNode; title: React.ReactNode; children: React.ReactNode; onDismiss: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-peach/25 bg-peach/[0.06] p-3 pl-4 sm:p-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-peach/15 text-peach" aria-hidden>{icon}</span>
      <p className="min-w-0 flex-1 text-sm font-semibold text-ink">{title}</p>
      <div className="flex shrink-0 items-center gap-1">
        {children}
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Food page prompts, at most one at a time:
 * - no targets yet (and never dismissed): "Set your targets";
 * - weight moved ≥2 kg / 2.5% from the weight the targets were based on: one-tap update.
 */
export function TargetsPrompts({ onOpenCalculator, className }: { onOpenCalculator: () => void; className?: string }) {
  const s = useSettings();
  const latest = useLatestBodyweight();
  const today = useToday();
  const [busy, setBusy] = React.useState(false);
  if (!s || latest === undefined) return null;

  const plan = s.goals.plan;
  const unit = s.weightUnit;

  if (!anyTarget(s.nutritionTargets) && !s.goals.targetsPromptDismissed) {
    return (
      <div className={className}>
        <PromptCard icon={<Calculator className="h-4 w-4" />} title="Set your targets" onDismiss={() => void dismissTargetsPrompt()}>
          <Button size="sm" onClick={onOpenCalculator}>Calculate</Button>
        </PromptCard>
      </div>
    );
  }

  const w = latest?.weightKg ?? null;
  const drifted = !!plan && w !== null && weightDrifted(plan.basisWeightKg, w);
  const dismissedHere = plan?.dismissedWeightKg != null && w !== null && !weightDrifted(plan.dismissedWeightKg, w);
  if (!drifted || dismissedHere || w === null) return null;

  const update = async () => {
    setBusy(true);
    try {
      if (await recalcAtWeight(w, today)) toast.success("Targets updated", { body: `Based on ${fmtWeight(w, unit, 1)}` });
      else onOpenCalculator();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <PromptCard
        icon={<Scale className="h-4 w-4" />}
        title={<>Weight changed to <span className="tnum">{fmtWeight(w, unit, 1)}</span> — update targets?</>}
        onDismiss={() => void dismissWeightPrompt(w)}
      >
        <Button size="sm" disabled={busy} onClick={() => void update()}>Update</Button>
      </PromptCard>
    </div>
  );
}
