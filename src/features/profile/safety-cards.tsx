"use client";
import { Siren } from "lucide-react";
import { Badge, Button, Sheet } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import { usesInhaler } from "@/lib/settings-health";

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

// The gym inventory editor lives in its own file; re-exported for existing imports.
export { GymInventorySheet, gymSummary } from "./gym-inventory-sheet";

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
