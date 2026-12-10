"use client";
import { Cable, Columns2, Dumbbell, Siren, Weight } from "lucide-react";
import { Badge, Button, Sheet } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { GYM } from "@/lib/seed/program";
import { useSettings } from "@/lib/settings";
import { usesInhaler } from "@/lib/settings-health";
import { fmtNum } from "@/lib/units";

const INHALER_RULE = { title: "Reliever inhaler at the bench", body: "Within reach for every session, warm-ups included." };
const UNIVERSAL_RULES = [
  { title: "Squat safety arms set", body: "Inside the rack, arms just below the bottom position on every set." },
  { title: "Smith stoppers set", body: "Before the first rep of every Smith machine exercise." },
  { title: "Never grind a barbell set", body: "Stop with at least 1 rep in reserve. There is no spotter." },
];

type SheetProps = { open: boolean; onOpenChange: (v: boolean) => void };

/** Row value for the profile list, e.g. "4 rules". */
export function safetySummary(s: Settings): string {
  return `${UNIVERSAL_RULES.length + (usesInhaler(s) ? 1 : 0)} rules`;
}

/** Row value for the profile list, e.g. "20 kg bar". */
export function gymSummary(): string {
  return `${GYM.barKg} kg bar`;
}

/** The user's own situation and safety rules. Inhaler lines only when profile.usesInhaler is on. */
export function HealthSafetySheet({ open, onOpenChange }: SheetProps) {
  const s = useSettings();
  const inhaler = usesInhaler(s);
  // Settings rows from before the field existed are the original owner's: keep their own notes.
  const legacyOwner = !!s && s.profile.usesInhaler === undefined;
  const rules = inhaler ? [INHALER_RULE, ...UNIVERSAL_RULES] : UNIVERSAL_RULES;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Health & safety" footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}>
      <div className="flex flex-wrap gap-2 pt-1">
        <Badge tone="warn">Trains alone · no spotter</Badge>
        {inhaler && <Badge tone="info">{legacyOwner ? "Acute asthma · reliever inhaler" : "Reliever inhaler"}</Badge>}
        {legacyOwner && <Badge tone="good">Cleared by a doctor to train hard</Badge>}
      </div>

      <ul className="mt-4 grid gap-2">
        {rules.map((r, i) => (
          <li key={r.title} className="flex gap-3 rounded-xl border border-line/60 bg-bg/40 p-3">
            <span className="tnum grid h-6 w-6 shrink-0 place-items-center rounded-full bg-peach/12 text-xs font-bold text-peach">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{r.title}</p>
              <p className="mt-0.5 text-xs text-muted">{r.body}</p>
            </div>
          </li>
        ))}
      </ul>

      <div role="note" className="mt-4 rounded-xl border border-bad/35 bg-bad/10 p-3.5">
        <div className="flex items-center gap-2 text-sm font-bold text-bad">
          <Siren className="h-4 w-4 shrink-0" aria-hidden />
          Stop and seek medical attention
        </div>
        <p className="mt-1.5 text-sm text-ink/90">
          Chest pain, unusual breathlessness, dizziness or fainting: end the session straight away. Don&apos;t train through it.
        </p>
      </div>
    </Sheet>
  );
}

function Chips({ values, unit }: { values: number[]; unit: string }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {values.map((v) => (
        <li key={v} className="tnum rounded-lg border border-line/70 bg-bg/50 px-2 py-1 text-xs font-semibold text-ink">
          {fmtNum(v, 2)}
          <span className="ml-0.5 font-medium text-muted">{unit}</span>
        </li>
      ))}
    </ul>
  );
}

/** Equipment the programme is built around (seed/program.ts GYM). Loads are shown in kg, as stocked. */
export function GymInventorySheet({ open, onOpenChange }: SheetProps) {
  const missing = [27.5, 32.5].filter((w) => !GYM.dumbbellsKg.includes(w));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Gym inventory" footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}>
      <div className="space-y-5 pt-1">
        <section>
          <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Weight className="h-4 w-4 text-muted" aria-hidden />
            Barbell <span className="tnum font-normal text-muted">· {GYM.barKg} kg bar · smallest jump {fmtNum(GYM.smallestBarbellJumpKg, 2)} kg</span>
          </h4>
          <p className="mt-1 text-xs text-muted">Plates</p>
          <Chips values={GYM.platesKg} unit="kg" />
        </section>
        <section>
          <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Dumbbell className="h-4 w-4 text-muted" aria-hidden />
            Dumbbells <span className="font-normal text-muted">· per hand</span>
          </h4>
          <Chips values={GYM.dumbbellsKg} unit="kg" />
          {missing.length > 0 && (
            <p className="mt-2 text-xs text-warn">No {missing.map((m) => `${fmtNum(m, 2)} kg`).join(" or ")} dumbbells: 25 kg jumps straight to 30, then 35.</p>
          )}
        </section>
        <section className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Cable className="h-4 w-4 text-muted" aria-hidden />Cables</p>
            <p className="mt-1 text-xs text-muted">Uneven stack increments. Progress by the next pin.</p>
          </div>
          <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Columns2 className="h-4 w-4 text-muted" aria-hidden />Smith machine</p>
            <p className="mt-1 text-xs text-muted">Bar weight unknown. Log the plates only.</p>
          </div>
        </section>
      </div>
    </Sheet>
  );
}
