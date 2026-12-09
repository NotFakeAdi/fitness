"use client";
import * as React from "react";
import { motion } from "motion/react";
import { ArrowDown, ArrowRight, ArrowUp, Check, Info, X } from "lucide-react";
import { Badge, Button, NumberInput, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { toKg, round, kgTo } from "@/lib/units";
import type { Recommendation } from "@/lib/types";
import { acceptRecommendation, dismissRecommendation, exerciseLoadType } from "@/lib/training/ops";
import { exName, fmtLoad, useExerciseMap, useUnit } from "./hooks";

const KIND = {
  increase: { label: "Progress", tone: "good" as const, icon: ArrowUp },
  reduce: { label: "Reduce", tone: "warn" as const, icon: ArrowDown },
  deload: { label: "Deload", tone: "warn" as const, icon: ArrowDown },
  hold: { label: "Hold", tone: "neutral" as const, icon: ArrowRight },
  info: { label: "Calibrated", tone: "info" as const, icon: Info },
};

export function RecommendationCard({ rec, compact }: { rec: Recommendation; compact?: boolean }) {
  const exMap = useExerciseMap();
  const unit = useUnit();
  const ex = exMap.get(rec.exerciseId);
  const lt = exerciseLoadType(ex, rec.exerciseId);
  const k = KIND[rec.kind];
  const needsNumber = rec.toWeight === null && rec.status === "pending";
  const [custom, setCustom] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);

  const accept = async () => {
    setBusy(true);
    try {
      const to = needsNumber && custom !== null ? round(toKg(custom, unit), 3) : undefined;
      await acceptRecommendation(rec.id, to);
      toast.success(`${exName(exMap, rec.exerciseId)}: ${to !== undefined || rec.toWeight !== null ? `now ${fmtLoad(to ?? rec.toWeight, unit, lt)}` : "noted"}`, {
        body: to === undefined && rec.toWeight === null ? "Type the new pin in the logger next time; it will be remembered." : "Your programme was updated.",
      });
    } finally {
      setBusy(false);
    }
  };
  const dismiss = async () => {
    setBusy(true);
    await dismissRecommendation(rec.id);
    setBusy(false);
    toast.info("Dismissed. Prescription unchanged.");
  };

  return (
    <motion.div layout className={cn("rounded-2xl border border-line/70 bg-bg/40 p-3.5", rec.status !== "pending" && "opacity-70")}>
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", k.tone === "good" ? "bg-good/15 text-good" : k.tone === "warn" ? "bg-warn/15 text-warn" : k.tone === "info" ? "bg-info/15 text-info" : "bg-white/5 text-muted")}>
          <k.icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{exName(exMap, rec.exerciseId)}</span>
            <Badge tone={k.tone}>{k.label}</Badge>
            {rec.status !== "pending" && <Badge tone={rec.status === "accepted" ? "good" : "neutral"}>{rec.status}</Badge>}
          </div>
          <div className="tnum mt-1 text-sm text-ink">
            {fmtLoad(rec.fromWeight, unit, lt)} <ArrowRight className="mx-0.5 inline h-3.5 w-3.5 text-muted" aria-label="to" />{" "}
            <span className="font-semibold">{rec.toWeight !== null ? fmtLoad(rec.toWeight, unit, lt) : lt === "assisted" ? "one pin less assist" : "next pin"}</span>
          </div>
          {!compact && <p className="mt-1 text-sm text-muted">{rec.reason}</p>}
        </div>
      </div>
      {rec.status === "pending" && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {needsNumber && (
            <label className="mr-auto flex items-center gap-2 text-xs text-muted">
              New pin
              <NumberInput
                value={custom}
                onValue={setCustom}
                placeholder={rec.fromWeight !== null ? String(round(kgTo(rec.fromWeight, unit), 2)) : unit}
                className="h-10 w-24"
                aria-label={`New pin weight in ${unit} (optional)`}
              />
            </label>
          )}
          <Button variant="ghost" size="md" onClick={dismiss} disabled={busy} aria-label={`Dismiss recommendation for ${exName(exMap, rec.exerciseId)}`}>
            <X className="h-4 w-4" /> Dismiss
          </Button>
          <Button size="md" onClick={accept} disabled={busy} aria-label={`Accept recommendation for ${exName(exMap, rec.exerciseId)}`}>
            <Check className="h-4 w-4" /> Accept
          </Button>
        </div>
      )}
    </motion.div>
  );
}
