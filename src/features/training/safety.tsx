"use client";
import * as React from "react";
import { Ban, Check, HeartPulse, ShieldCheck } from "lucide-react";
import { Button, Sheet } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { showInhalerCheck, usesInhaler } from "@/lib/settings-health";

/** Personal: only for users who said they use a reliever inhaler (Settings › profile.usesInhaler). */
export const INHALER_CHECK = { text: "Reliever inhaler within reach" };

/** Universal rules, shown to everyone. */
export const UNIVERSAL_CHECKS = [
  { text: "Squat safety arms just below the bottom" },
  { text: "Smith stoppers set before loading" },
  { text: "Barbell sets: stop at 1+ rep in reserve" },
];

export function safetyChecks(inhaler: boolean) {
  return inhaler ? [INHALER_CHECK, ...UNIVERSAL_CHECKS] : UNIVERSAL_CHECKS;
}

export function SafetySheet({ open, onOpenChange, onAcknowledge, busy }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAcknowledge: () => void | Promise<void>;
  busy?: boolean;
}) {
  const s = useSettings();
  const checks = safetyChecks(showInhalerCheck(s));
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Safety check"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="lg" disabled={busy} onClick={() => void onAcknowledge()} className="min-w-40">
            <ShieldCheck className="h-5 w-5" /> Start
          </Button>
        </>
      }
    >
      <ul className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line/70 bg-bg/40">
        {checks.map((c) => (
          <li key={c.text} className="flex min-h-12 items-center gap-3 px-3 py-2.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-peach/15 text-peach" aria-hidden>
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
            <span className="text-sm text-ink">{c.text}</span>
          </li>
        ))}
      </ul>
      <SafetyCareNote className="mt-3" />
    </Sheet>
  );
}

/** Confirm for "Stop for safety". */
export function StopForSafetySheet({ open, onOpenChange, onStop }: { open: boolean; onOpenChange: (v: boolean) => void; onStop: () => void | Promise<void> }) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Stop for safety?"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Keep training</Button>
          <Button variant="danger" size="lg" onClick={() => void onStop()}>
            <Ban className="h-5 w-5" /> Stop now
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">Completed sets are saved. Never counts as a failed attempt.</p>
      <SafetyCareNote className="mt-3" />
    </Sheet>
  );
}

export function SafetyCareNote({ className }: { className?: string }) {
  const inhaler = usesInhaler(useSettings());
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad/[0.07] px-3 py-2.5 ${className ?? ""}`}>
      <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-bad" aria-hidden />
      <p className="text-xs text-ink">
        Chest pain, breathlessness, dizziness or fainting: stop and seek medical care.
        {inhaler && " Use your reliever inhaler as prescribed."}
      </p>
    </div>
  );
}
