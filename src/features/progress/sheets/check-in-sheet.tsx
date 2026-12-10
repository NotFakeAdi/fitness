"use client";
import * as React from "react";
import { Badge, Field, Input, NumberInput, Sheet, Textarea, toast } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { CheckIn, DateKey } from "@/lib/types";
import { cn } from "@/lib/cn";
import { checkInFor } from "@/lib/progress/recovery";
import { useCheckins } from "../data";
import { createRec, softDelete, updateRec } from "../write";
import { ErrorText, FormActions, useSaving } from "./shared";

type ScaleKey = "sleepQuality" | "energy" | "soreness" | "readiness";
const SCALES: { key: ScaleKey; label: string; low: string; high: string }[] = [
  { key: "sleepQuality", label: "Sleep quality", low: "Poor", high: "Great" },
  { key: "energy", label: "Energy", low: "Drained", high: "Full" },
  { key: "soreness", label: "Soreness", low: "None", high: "Very sore" },
  { key: "readiness", label: "Readiness to train", low: "Low", high: "Ready" },
];

export function Rating({ value, onChange, low, high, label }: { value: number | null; onChange: (v: number | null) => void; low: string; high: string; label: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-muted">
        <span>{label}</span>
        {value !== null && <button type="button" className="text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => onChange(null)}>Clear</button>}
      </div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn(
              "h-10 rounded-xl border text-sm font-bold transition-colors tnum",
              value === n ? "border-peach bg-peach text-bg" : "border-line text-muted hover:border-muted hover:text-ink",
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted/80"><span>1 · {low}</span><span>5 · {high}</span></div>
    </div>
  );
}

export function CheckInSheet({ open, onOpenChange, date }: { open: boolean; onOpenChange: (v: boolean) => void; date?: DateKey }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Daily check-in" description="One per day. Fill in only what you want to track.">
      <CheckInForm key={date ?? "today"} initialDate={date} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

type CheckInFields = Pick<CheckIn, "sleepHours" | "sleepQuality" | "energy" | "soreness" | "readiness" | "notes">;
const emptyCheckIn: CheckInFields = { sleepHours: null, sleepQuality: null, energy: null, soreness: null, readiness: null, notes: "" };
const pickFields = (c: CheckIn | null): CheckInFields => (c ? { sleepHours: c.sleepHours, sleepQuality: c.sleepQuality, energy: c.energy, soreness: c.soreness, readiness: c.readiness, notes: c.notes } : emptyCheckIn);

function CheckInForm({ initialDate, onDone }: { initialDate?: DateKey; onDone: () => void }) {
  const today = useToday();
  const checkins = useCheckins();
  const [date, setDate] = React.useState<DateKey>(initialDate ?? today);
  const [f, setF] = React.useState<CheckInFields>(emptyCheckIn);
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const [saving, setSaving, saveLock] = useSaving();
  const [error, setError] = React.useState<string | null>(null);
  const existing = checkins ? checkInFor(checkins, date) : null;

  // Load the existing check-in for the chosen date (once per date) so we edit instead of duplicating.
  if (checkins && loadedFor !== date) {
    setLoadedFor(date);
    setF(pickFields(existing));
  }

  const set = <K extends keyof CheckInFields>(k: K, v: CheckInFields[K]) => setF((p) => ({ ...p, [k]: v }));
  const empty = f.sleepHours === null && f.sleepQuality === null && f.energy === null && f.soreness === null && f.readiness === null && !f.notes.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLock.current) return;
    if (f.sleepHours !== null && (f.sleepHours < 0 || f.sleepHours > 24)) return setError("Sleep must be between 0 and 24 hours.");
    if (empty) return setError("Fill in at least one field.");
    setSaving(true);
    try {
      const data = { ...f, notes: f.notes.trim(), dateKey: date };
      if (existing) await updateRec("checkins", existing.id, data);
      else await createRec("checkins", data);
      toast.success(existing ? "Check-in updated" : "Check-in saved", { body: formatDateKey(date) });
      onDone();
    } catch (err) {
      toast.error("Could not save", { body: String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <Field label="Sleep (hours)">
          <NumberInput value={f.sleepHours} onValue={(v) => { set("sleepHours", v); setError(null); }} placeholder="e.g. 7.5" />
        </Field>
      </div>
      {existing && <p className="text-xs text-muted"><Badge tone="info">Editing</Badge> You already checked in for {formatDateKey(date)}; saving updates it.</p>}
      {SCALES.map((sc) => (
        <Rating key={sc.key} label={sc.label} low={sc.low} high={sc.high} value={f[sc.key]} onChange={(v) => { set(sc.key, v); setError(null); }} />
      ))}
      <Field label="Notes" hint="optional">
        <Textarea value={f.notes} onChange={(e) => { set("notes", e.target.value); setError(null); }} rows={2} placeholder="Anything worth remembering" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <FormActions onCancel={onDone} saving={saving} saveLabel={existing ? "Update" : "Save"} onDelete={existing ? async () => { await softDelete("checkins", existing.id, "Check-in"); onDone(); } : undefined} />
    </form>
  );
}
