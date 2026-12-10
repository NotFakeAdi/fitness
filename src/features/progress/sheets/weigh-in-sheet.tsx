"use client";
import * as React from "react";
import { Badge, Field, NumberInput, Sheet, Textarea, toast } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { BodyweightEntry, DateKey } from "@/lib/types";
import { weighInDaysThisWeek } from "@/lib/progress/bodyweight";
import { wallTime, zonedToIso } from "@/lib/progress/tz";
import { useBodyweights } from "../data";
import { fmtNum, kgTo, toKg } from "../format";
import { createRec, softDelete, updateRec } from "../write";
import { DateTimeFields, ErrorText, FormActions, round, useTz, useRefocus, useSaving } from "./shared";

export function WeighInSheet({ open, onOpenChange, entry, defaultDate }: { open: boolean; onOpenChange: (v: boolean) => void; entry?: BodyweightEntry | null; defaultDate?: DateKey }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={entry ? "Edit weigh-in" : "Log weigh-in"} description="Morning weigh-ins, 3–4 per week, give the steadiest weekly average.">
      <WeighInForm key={entry?.id ?? "new"} entry={entry ?? null} defaultDate={defaultDate} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

function WeighInForm({ entry, defaultDate, onDone }: { entry: BodyweightEntry | null; defaultDate?: DateKey; onDone: () => void }) {
  const s = useSettings();
  const unit = s?.weightUnit ?? "kg";
  const tz = useTz();
  const today = useToday();
  const all = useBodyweights();
  const [weight, setWeight] = React.useState<number | null>(entry ? round(kgTo(entry.weightKg, unit), 2) : null);
  const [date, setDate] = React.useState<DateKey>(entry?.dateKey ?? defaultDate ?? today);
  const [time, setTime] = React.useState(() => (entry ? wallTime(entry.measuredAt, tz) : wallTime(Date.now(), tz)));
  const [note, setNote] = React.useState(entry?.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving, saveLock] = useSaving();
  const count = all ? weighInDaysThisWeek(all, today) : null;
  const formRef = useRefocus<HTMLFormElement>("input[inputmode=decimal]");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLock.current) return;
    if (weight === null) return setError("Enter your weight.");
    const kg = toKg(weight, unit);
    if (kg < 20 || kg > 400) return setError(`That looks off: ${fmtNum(weight, 1)} ${unit}. Check the number and unit.`);
    setSaving(true);
    try {
      const data = { dateKey: date, measuredAt: zonedToIso(date, time || "07:00", tz), weightKg: kg, note: note.trim() };
      if (entry) await updateRec("bodyweights", entry.id, data);
      else await createRec("bodyweights", data);
      toast.success(entry ? "Weigh-in updated" : "Weigh-in logged", { body: `${fmtNum(weight, 2)} ${unit} · ${formatDateKey(date)}` });
      onDone();
    } catch (err) {
      toast.error("Could not save", { body: String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-4">
      <Field label={`Weight (${unit})`}>
        <NumberInput value={weight} onValue={(v) => { setWeight(v); setError(null); }} placeholder={unit === "kg" ? "e.g. 82.4" : "e.g. 181.6"} autoFocus className="h-14 text-2xl font-bold" aria-invalid={!!error} />
        <ErrorText>{error}</ErrorText>
      </Field>
      <DateTimeFields date={date} time={time} onDate={setDate} onTime={setTime} today={today} />
      <Field label="Note" hint="optional">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. after a high-salt dinner" rows={2} />
      </Field>
      {count !== null && !entry && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <Badge tone={count >= 3 ? "good" : "neutral"}>{count} of 3–4</Badge> weigh-in days logged this week (Mon–Sun)
        </p>
      )}
      <FormActions onCancel={onDone} saving={saving} onDelete={entry ? async () => { await softDelete("bodyweights", entry.id, "Weigh-in"); onDone(); } : undefined} />
    </form>
  );
}
