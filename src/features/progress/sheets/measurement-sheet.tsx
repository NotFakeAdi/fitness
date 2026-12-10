"use client";
import * as React from "react";
import { Plus } from "lucide-react";
import { Button, Field, Input, NumberInput, Sheet, Textarea, toast } from "@/components/ui";
import { repo } from "@/lib/repo";
import { getSettings, updateSettings, useSettings, useToday } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { DateKey, MeasurementEntry } from "@/lib/types";
import { wallTime, zonedToIso } from "@/lib/progress/tz";
import { capitalize, cmTo, fmtNum, lengthUnitOf, toCm } from "../format";
import { createRec, softDelete, updateRec } from "../write";
import { DateTimeFields, ErrorText, FormActions, round, useTz, useSaving } from "./shared";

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
  const [saving, setSaving, saveLock] = useSaving();

  const filled = Object.entries(values).filter(([, v]) => v !== null && v > 0) as [string, number][];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLock.current) return;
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
