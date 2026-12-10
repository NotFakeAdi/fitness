"use client";
import * as React from "react";
import { HeartPulse, ShieldAlert, ShieldCheck, Wind, Dumbbell, Ban } from "lucide-react";
import { Button, Sheet } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { showInhalerCheck, usesInhaler } from "@/lib/settings-health";

/** Personal: only for users who said they use a reliever inhaler (Settings › profile.usesInhaler). */
export const INHALER_CHECK = { icon: Wind, text: "Reliever inhaler is at the bench, within reach." };

/** Universal rules, shown to everyone. */
export const UNIVERSAL_CHECKS = [
  { icon: ShieldCheck, text: "Squat safety arms set just below the bottom position, every set including warm-ups." },
  { icon: ShieldCheck, text: "Smith machine stoppers set before loading." },
  { icon: Dumbbell, text: "Barbell sets never grind: stop with at least 1 rep in reserve." },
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
      title="Before you start"
      description="A 10-second safety check."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="lg" disabled={busy} onClick={() => void onAcknowledge()} className="min-w-44">
            <ShieldCheck className="h-5 w-5" /> All set, start
          </Button>
        </>
      }
    >
      <ul className="space-y-2.5">
        {checks.map((c) => (
          <li key={c.text} className="flex items-start gap-3 rounded-xl border border-line/70 bg-bg/40 p-3">
            <c.icon className="mt-0.5 h-5 w-5 shrink-0 text-peach" aria-hidden />
            <span className="text-sm text-ink">{c.text}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-start gap-3 rounded-xl border border-bad/40 bg-bad/10 p-3">
        <HeartPulse className="mt-0.5 h-5 w-5 shrink-0 text-bad" aria-hidden />
        <p className="text-sm text-ink">
          <strong className="font-semibold">Chest pain, unusual breathlessness, dizziness or fainting:</strong> stop the session and seek medical care.
          Use <span className="font-semibold text-bad">Stop for safety</span> at the top of the logger at any time.
        </p>
      </div>
    </Sheet>
  );
}

/** Confirm + explanation for "Stop for safety". */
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
      <p className="text-sm text-muted">
        The session ends now and is logged as <span className="font-semibold text-ink">stopped for safety</span>. Sets you completed stay saved. It never counts as a failed attempt.
      </p>
      <SafetyCareNote className="mt-3" />
    </Sheet>
  );
}

export function SafetyCareNote({ className }: { className?: string }) {
  const inhaler = usesInhaler(useSettings());
  return (
    <div className={`flex items-start gap-3 rounded-xl border border-bad/40 bg-bad/10 p-3 ${className ?? ""}`}>
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-bad" aria-hidden />
      <p className="text-sm text-ink">
        If you have chest pain, unusual breathlessness, dizziness or fainting, stop and seek medical care now.
        {inhaler && " Use your reliever inhaler as prescribed."}
      </p>
    </div>
  );
}
