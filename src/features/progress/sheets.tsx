"use client";
/**
 * Reusable log sheets for the progress module: weigh-ins, cardio, daily
 * check-ins and body measurements. Home and Training can open these too.
 *
 * Each sheet mounts a fresh form when it opens, so state always starts from
 * the entry being edited (or sensible defaults: today, now).
 */
import * as React from "react";
import Link from "next/link";
import { Footprints, Info, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Field, Input, NativeSelect, NumberInput, Sheet, Textarea, toast } from "@/components/ui";
import { repo } from "@/lib/repo";
import { getSettings, updateSettings, useSettings, useToday } from "@/lib/settings";
import { DEFAULT_TZ, formatDateKey } from "@/lib/time";
import type { BodyweightEntry, CardioEntry, CheckIn, DateKey, MeasurementEntry } from "@/lib/types";
import { cn } from "@/lib/cn";
import { weighInDaysThisWeek } from "@/lib/progress/bodyweight";
import { CARDIO_TYPES, HARD_LEG_CARDIO, isLegDay, nextProgramDay } from "@/lib/progress/cardio";
import { checkInFor } from "@/lib/progress/recovery";
import { wallTime, zonedToIso } from "@/lib/progress/tz";
import { useActiveProgram, useBodyweights, useCheckins, useSessions } from "./data";
import {
  capitalize, cmTo, distanceUnitOf, fmtNum, kgTo, kmTo, lengthUnitOf, toCm, toKg, toKm,
} from "./format";
import { createRec, softDelete, updateRec } from "./write";

// ------------------------------------------------------------------ shared bits

export { softDelete };

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

function useTz() {
  const s = useSettings();
  return s?.timezone ?? DEFAULT_TZ;
}

function FormActions({ onCancel, onDelete, saving, disabled, saveLabel = "Save" }: { onCancel: () => void; onDelete?: () => void; saving?: boolean; disabled?: boolean; saveLabel?: string }) {
  return (
    <div className="sticky -bottom-5 -mx-5 -mb-5 mt-5 flex flex-wrap items-center gap-2 border-t border-line bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {onDelete && (
        <Button variant="danger" size="md" onClick={onDelete} aria-label="Delete">
          <Trash2 className="h-4 w-4" /> Delete
        </Button>
      )}
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={disabled || saving}>{saving ? "Saving…" : saveLabel}</Button>
      </div>
    </div>
  );
}

function ErrorText({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-1.5 text-xs font-medium text-bad" role="alert">{children}</p>;
}

function DateTimeFields({ date, time, onDate, onTime, today, timeOptional }: { date: DateKey; time: string; onDate: (v: DateKey) => void; onTime: (v: string) => void; today: DateKey; timeOptional?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Date">
        <Input type="date" value={date} max={today} onChange={(e) => e.target.value && onDate(e.target.value)} required />
      </Field>
      <Field label="Time" hint={timeOptional ? "optional" : undefined}>
        <Input type="time" value={time} onChange={(e) => onTime(e.target.value)} required={!timeOptional} />
      </Field>
    </div>
  );
}

// ------------------------------------------------------------------ weigh-in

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
  const [saving, setSaving] = React.useState(false);
  const count = all ? weighInDaysThisWeek(all, today) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    <form onSubmit={submit} className="space-y-4">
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

// ------------------------------------------------------------------ cardio

export const CARDIO_LABEL: Record<CardioEntry["type"], string> = {
  "incline walk": "Incline walk", elliptical: "Elliptical", "stair master": "Stair master", walk: "Walk", bike: "Bike", run: "Run", intervals: "Intervals", other: "Other",
};

export function CardioSheet({ open, onOpenChange, entry, defaultDate, defaultSessionId }: { open: boolean; onOpenChange: (v: boolean) => void; entry?: CardioEntry | null; defaultDate?: DateKey; defaultSessionId?: string | null }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={entry ? "Edit cardio" : "Log cardio"} description="Only duration is required; add the rest if you tracked it.">
      <CardioForm key={entry?.id ?? "new"} entry={entry ?? null} defaultDate={defaultDate} defaultSessionId={defaultSessionId ?? null} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

function CardioForm({ entry, defaultDate, defaultSessionId, onDone }: { entry: CardioEntry | null; defaultDate?: DateKey; defaultSessionId: string | null; onDone: () => void }) {
  const s = useSettings();
  const tz = useTz();
  const today = useToday();
  const du = distanceUnitOf(s);
  const sessions = useSessions();
  const program = useActiveProgram();
  const [type, setType] = React.useState<CardioEntry["type"]>(entry?.type ?? "incline walk");
  const [date, setDate] = React.useState<DateKey>(entry?.dateKey ?? defaultDate ?? today);
  const [time, setTime] = React.useState(entry?.startedAt ? wallTime(entry.startedAt, tz) : "");
  const [duration, setDuration] = React.useState<number | null>(entry?.durationMin ?? null);
  const [distance, setDistance] = React.useState<number | null>(entry?.distanceKm != null ? round(kmTo(entry.distanceKm, du), 2) : null);
  const [incline, setIncline] = React.useState<number | null>(entry?.inclinePct ?? null);
  const [resistance, setResistance] = React.useState<number | null>(entry?.resistance ?? null);
  const [speed, setSpeed] = React.useState<number | null>(entry?.speedKmh != null ? round(kmTo(entry.speedKmh, du), 2) : null);
  const [hr, setHr] = React.useState<number | null>(entry?.avgHr ?? null);
  const [notes, setNotes] = React.useState(entry?.notes ?? "");
  const [sessionId, setSessionId] = React.useState<string | null>(entry ? entry.sessionId : defaultSessionId);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const sameDay = (sessions ?? []).filter((x) => x.dateKey === date && x.status !== "scheduled");
  const next = program && sessions ? nextProgramDay(program, sessions) : null;
  const legNote = HARD_LEG_CARDIO.includes(type) && isLegDay(next);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duration || duration <= 0) return setError("Enter how many minutes.");
    if (duration > 600) return setError("That is over 10 hours. Check the minutes.");
    if (hr !== null && (hr < 30 || hr > 230)) return setError("Average heart rate should be between 30 and 230 bpm.");
    setSaving(true);
    try {
      const data = {
        dateKey: date,
        startedAt: time ? zonedToIso(date, time, tz) : null,
        sessionId: sameDay.some((x) => x.id === sessionId) ? sessionId : null,
        type,
        durationMin: duration,
        distanceKm: distance !== null ? toKm(distance, du) : null,
        inclinePct: incline,
        resistance,
        speedKmh: speed !== null ? toKm(speed, du) : null,
        avgHr: hr,
        notes: notes.trim(),
      };
      if (entry) await updateRec("cardio", entry.id, data);
      else await createRec("cardio", data);
      toast.success(entry ? "Cardio updated" : "Cardio logged", { body: `${CARDIO_LABEL[type]} · ${fmtNum(duration, 0)} min` });
      onDone();
    } catch (err) {
      toast.error("Could not save", { body: String(err) });
    } finally {
      setSaving(false);
    }
  };

  const showIncline = type === "incline walk" || type === "walk" || type === "run" || type === "stair master" || type === "other";
  const showResistance = type === "elliptical" || type === "bike" || type === "stair master" || type === "other";

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Type</span>
        <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-4">
          {CARDIO_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn(
                "rounded-xl border px-2 py-2 text-xs font-semibold transition-colors",
                type === t ? "border-peach/70 bg-peach/15 text-peach" : "border-line text-muted hover:border-muted hover:text-ink",
              )}
            >
              {CARDIO_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      {legNote && next && (
        <div className="flex gap-2.5 rounded-xl border border-info/30 bg-info/10 p-3 text-xs text-ink/90">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
          <p>Your next programme day is <b>{next.name}</b>. {CARDIO_LABEL[type]} can leave your legs tired for it — an easy incline walk or the elliptical is the usual choice before a leg day. Your call.</p>
        </div>
      )}
      <Field label="Duration (min)">
        <NumberInput value={duration} onValue={(v) => { setDuration(v); setError(null); }} decimals={false} placeholder="e.g. 30" autoFocus={!entry} className="h-12 text-xl font-bold" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <DateTimeFields date={date} time={time} onDate={setDate} onTime={setTime} today={today} timeOptional />
      {sameDay.length > 0 && (
        <Field label="After a lifting session?" hint="optional">
          <NativeSelect value={sessionId ?? ""} onChange={(e) => setSessionId(e.target.value || null)}>
            <option value="">Not linked</option>
            {sameDay.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status !== "completed" ? ` (${x.status.replace("_", " ")})` : ""}</option>)}
          </NativeSelect>
        </Field>
      )}
      <div>
        <p className="mb-2 text-xs font-medium text-muted">Optional details — leave blank if you didn&apos;t track them</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Distance (${du})`}><NumberInput value={distance} onValue={setDistance} placeholder="–" /></Field>
          <Field label={`Speed (${du === "km" ? "km/h" : "mph"})`}><NumberInput value={speed} onValue={setSpeed} placeholder="–" /></Field>
          {showIncline && <Field label="Incline (%)"><NumberInput value={incline} onValue={setIncline} placeholder="–" /></Field>}
          {showResistance && <Field label="Resistance (level)"><NumberInput value={resistance} onValue={setResistance} placeholder="–" /></Field>}
          <Field label="Avg heart rate (bpm)"><NumberInput value={hr} onValue={setHr} decimals={false} placeholder="–" /></Field>
        </div>
      </div>
      <Field label="Notes" hint="optional">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="How it felt" />
      </Field>
      <FormActions onCancel={onDone} saving={saving} onDelete={entry ? async () => { await softDelete("cardio", entry.id, "Cardio"); onDone(); } : undefined} />
    </form>
  );
}

// ------------------------------------------------------------------ check-in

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
  const [saving, setSaving] = React.useState(false);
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

// ------------------------------------------------------------------ measurements

export function MeasurementSheet({ open, onOpenChange, entry, defaultSite }: { open: boolean; onOpenChange: (v: boolean) => void; entry?: MeasurementEntry | null; defaultSite?: string }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={entry ? `Edit ${entry.site}` : "Log measurements"} description={entry ? undefined : "Fill in only the sites you measured; blanks are not saved."}>
      {entry ? (
        <MeasurementEditForm key={entry.id} entry={entry} onDone={() => onOpenChange(false)} />
      ) : (
        <MeasurementForm key={defaultSite ?? "new"} focusSite={defaultSite} onDone={() => onOpenChange(false)} />
      )}
    </Sheet>
  );
}

export async function addMeasurementSite(name: string): Promise<string | null> {
  const site = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (!site) return null;
  const s = await getSettings();
  if (s.measurementSites.includes(site)) return site;
  await updateSettings({ measurementSites: [...s.measurementSites, site] });
  return site;
}

function MeasurementForm({ focusSite, onDone }: { focusSite?: string; onDone: () => void }) {
  const s = useSettings();
  const tz = useTz();
  const today = useToday();
  const lu = lengthUnitOf(s);
  const sites = s?.measurementSites ?? [];
  const [values, setValues] = React.useState<Record<string, number | null>>({});
  const [date, setDate] = React.useState<DateKey>(today);
  const [time, setTime] = React.useState(() => wallTime(Date.now(), tz));
  const [note, setNote] = React.useState("");
  const [newSite, setNewSite] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const filled = Object.entries(values).filter(([, v]) => v !== null && v > 0) as [string, number][];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (filled.length === 0) return setError("Enter at least one measurement.");
    const bad = filled.find(([, v]) => toCm(v, lu) > 300);
    if (bad) return setError(`${capitalize(bad[0])}: ${fmtNum(bad[1])} ${lu} looks too large.`);
    setSaving(true);
    try {
      const measuredAt = zonedToIso(date, time || "07:00", tz);
      await repo.batch(["measurements"], async () => {
        for (const [site, v] of filled) await createRec("measurements", { dateKey: date, measuredAt, site, valueCm: toCm(v, lu), note: note.trim() });
      });
      toast.success(`${filled.length} measurement${filled.length === 1 ? "" : "s"} saved`, { body: formatDateKey(date) });
      onDone();
    } catch (err) {
      toast.error("Could not save", { body: String(err) });
    } finally {
      setSaving(false);
    }
  };

  const addSite = async () => {
    const site = await addMeasurementSite(newSite);
    if (site) { setNewSite(""); toast.success(`Added “${site}”`); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DateTimeFields date={date} time={time} onDate={setDate} onTime={setTime} today={today} />
      <div className="grid grid-cols-2 gap-3">
        {sites.map((site) => (
          <Field key={site} label={`${capitalize(site)} (${lu})`}>
            <NumberInput value={values[site] ?? null} onValue={(v) => { setValues((p) => ({ ...p, [site]: v })); setError(null); }} placeholder="–" autoFocus={site === focusSite} />
          </Field>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={newSite} onChange={(e) => setNewSite(e.target.value)} placeholder="Add a site, e.g. hips" className="h-10" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addSite(); } }} aria-label="New measurement site" />
        <Button variant="secondary" onClick={addSite} disabled={!newSite.trim()}><Plus className="h-4 w-4" /> Add</Button>
      </div>
      <Field label="Note" hint="optional">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. relaxed, at the navel" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <FormActions onCancel={onDone} saving={saving} saveLabel={filled.length ? `Save ${filled.length}` : "Save"} />
    </form>
  );
}

function MeasurementEditForm({ entry, onDone }: { entry: MeasurementEntry; onDone: () => void }) {
  const s = useSettings();
  const tz = useTz();
  const today = useToday();
  const lu = lengthUnitOf(s);
  const [value, setValue] = React.useState<number | null>(round(cmTo(entry.valueCm, lu), 2));
  const [date, setDate] = React.useState<DateKey>(entry.dateKey);
  const [time, setTime] = React.useState(wallTime(entry.measuredAt, tz));
  const [note, setNote] = React.useState(entry.note);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (value === null || value <= 0) return setError("Enter a value.");
    await updateRec("measurements", entry.id, { valueCm: toCm(value, lu), dateKey: date, measuredAt: zonedToIso(date, time || "07:00", tz), note: note.trim() });
    toast.success("Measurement updated");
    onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={`${capitalize(entry.site)} (${lu})`}>
        <NumberInput value={value} onValue={(v) => { setValue(v); setError(null); }} autoFocus className="h-12 text-xl font-bold" />
        <ErrorText>{error}</ErrorText>
      </Field>
      <DateTimeFields date={date} time={time} onDate={setDate} onTime={setTime} today={today} />
      <Field label="Note" hint="optional"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
      <FormActions onCancel={onDone} onDelete={async () => { await softDelete("measurements", entry.id, "Measurement"); onDone(); }} />
    </form>
  );
}

// ------------------------------------------------------------------ quick actions

export type LogKind = "weighin" | "cardio" | "checkin" | "measurement";

/** One place that owns the open state of every log sheet. */
export function useLogSheets() {
  const [open, setOpen] = React.useState<LogKind | null>(null);
  const [date, setDate] = React.useState<DateKey | undefined>(undefined);
  const openSheet = React.useCallback((k: LogKind, d?: DateKey) => { setDate(d); setOpen(k); }, []);
  const sheets = (
    <>
      <WeighInSheet open={open === "weighin"} onOpenChange={(v) => !v && setOpen(null)} defaultDate={date} />
      <CardioSheet open={open === "cardio"} onOpenChange={(v) => !v && setOpen(null)} defaultDate={date} />
      <CheckInSheet open={open === "checkin"} onOpenChange={(v) => !v && setOpen(null)} date={date} />
      <MeasurementSheet open={open === "measurement"} onOpenChange={(v) => !v && setOpen(null)} />
    </>
  );
  return { open: openSheet, sheets };
}

export function LegDayHint() {
  const program = useActiveProgram();
  const sessions = useSessions();
  const next = program && sessions ? nextProgramDay(program, sessions) : null;
  if (!next) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted">
      <Footprints className="h-3.5 w-3.5" /> Next programme day: <span className="text-ink">{next.name}</span>
      {isLegDay(next) && <Badge tone="info">leg day</Badge>}
      <Link href="/training/program" className="ml-1 text-peach hover:underline">Programme</Link>
    </p>
  );
}
