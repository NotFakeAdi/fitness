"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button, Field, NumberInput, Sheet, toast } from "@/components/ui";
import { addHistoricalSet } from "@/lib/training/ops";
import type { WeightUnit } from "@/lib/types";
import { round, toKg } from "@/lib/units";

export function HistorySetActions({ exerciseId, unit }: { exerciseId: string; unit: WeightUnit }) {
  const [kind, setKind] = React.useState<"warmup" | "working" | null>(null);
  const [weight, setWeight] = React.useState<number | null>(null);
  const [reps, setReps] = React.useState<number | null>(null);
  const [rir, setRir] = React.useState<number | null>(null);
  const [seconds, setSeconds] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState(false);
  const formId = React.useId();
  const title = kind === "warmup" ? "Add prep set" : "Add main set";
  const valid = reps != null && Number.isInteger(reps) && reps > 0
    && (weight == null || weight >= 0) && (rir == null || rir >= 0)
    && (seconds == null || seconds > 0);

  function open(next: "warmup" | "working") {
    setWeight(null);
    setReps(null);
    setRir(null);
    setSeconds(null);
    setKind(next);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!kind || reps == null || !valid || saving) return;
    setSaving(true);
    try {
      await addHistoricalSet(exerciseId, kind, {
        weight: weight == null ? null : round(toKg(weight, unit), 3),
        reps,
        rir,
        durationSec: seconds ?? undefined,
      });
      setKind(null);
      toast.success(kind === "warmup" ? "Prep set added" : "Main set added");
    } catch {
      toast.error("Couldn't add this set");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-line/60 pt-3">
      <Button type="button" size="sm" variant="outline" onClick={() => open("warmup")}><Plus className="size-4" /> Add prep set</Button>
      <Button type="button" size="sm" variant="secondary" onClick={() => open("working")}><Plus className="size-4" /> Add main set</Button>
      <Sheet
        open={kind !== null}
        onOpenChange={(value) => { if (!value && !saving) setKind(null); }}
        title={title}
        footer={
          <>
            <Button variant="ghost" disabled={saving} onClick={() => setKind(null)}>Cancel</Button>
            <Button type="submit" form={formId} disabled={!valid || saving}>Save set</Button>
          </>
        }
      >
        <form id={formId} className="grid grid-cols-2 gap-3" onSubmit={save}>
          <Field label={`Weight (${unit})`}><NumberInput value={weight} onValue={setWeight} min={0} /></Field>
          <Field label="Reps"><NumberInput autoFocus value={reps} onValue={setReps} decimals={false} min={1} /></Field>
          <Field label="RIR (optional)"><NumberInput value={rir} onValue={setRir} min={0} /></Field>
          <Field label="Set time in seconds (optional)"><NumberInput value={seconds} onValue={setSeconds} min={0} /></Field>
        </form>
      </Sheet>
    </div>
  );
}
