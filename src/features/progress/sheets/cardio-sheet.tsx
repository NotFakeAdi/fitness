"use client";
import * as React from "react";
import { Info } from "lucide-react";
import { Field, NativeSelect, NumberInput, Sheet, Textarea, toast } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import type { CardioEntry, DateKey } from "@/lib/types";
import { cn } from "@/lib/cn";
import { CARDIO_TYPES, HARD_LEG_CARDIO, isLegDay, nextProgramDay } from "@/lib/progress/cardio";
import { wallTime, zonedToIso } from "@/lib/progress/tz";
import { useActiveProgram, useSessions } from "../data";
import { distanceUnitOf, fmtNum, kmTo, toKm } from "../format";
import { createRec, softDelete, updateRec } from "../write";
import { DateTimeFields, ErrorText, FormActions, round, useTz, useRefocus, useSaving } from "./shared";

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
  const [saving, setSaving, saveLock] = useSaving();
  const formRef = useRefocus<HTMLFormElement>('input[placeholder="e.g. 30"]', !entry);

  const sameDay = (sessions ?? []).filter((x) => x.dateKey === date && x.status !== "scheduled");
  const next = program && sessions ? nextProgramDay(program, sessions) : null;
  const legNote = HARD_LEG_CARDIO.includes(type) && isLegDay(next);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLock.current) return;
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
    <form ref={formRef} onSubmit={submit} className="space-y-4">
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
