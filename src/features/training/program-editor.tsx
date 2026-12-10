"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowDown, ArrowUp, BedDouble, ChevronDown, History, LayoutGrid, MoreVertical, Pencil, Plus, ScrollText, Settings2, Trash2,
} from "lucide-react";
import {
  Badge, Button, Card, CardTitle, Collapse, EmptyState, Field, Menu, NativeSelect, PageHeader, Segmented, Skeleton, Switch, inputClass, toast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { uuid } from "@/lib/repo";
import { formatDateTime } from "@/lib/time";
import { kgTo, round, toKg } from "@/lib/units";
import type { Program, ProgramDay, ProgramExercise, ProgressionKind, WeightUnit } from "@/lib/types";
import { exerciseLoadType, getExercise, mutateProgram } from "@/lib/training/ops";
import { ExerciseThumb } from "@/features/exercises/exercise-media";
import { ExercisePicker } from "@/features/exercises/exercise-picker";
import { DraftLine, DraftNumber, DraftText } from "./draft-input";
import { exName, fmtLoad, fmtRange, loadSuffix, useActiveProgram, useExerciseMap, usePendingRecommendations, useTz, useUnit } from "./hooks";
import { RecommendationCard } from "./recommendation-card";
import { blankDay, resizeBlock } from "@/lib/programs/templates";
import { NoProgrammeState, SplitPickerSheet } from "./split-picker";

/** Patch one programme exercise (read-modify-write from the database, serialized). */
function updatePe(programId: string, peId: string, patch: Partial<ProgramExercise>) {
  return mutateProgram(programId, (p) => {
    for (const d of p.days) {
      const i = d.exercises.findIndex((e) => e.id === peId);
      if (i >= 0) {
        d.exercises[i] = { ...d.exercises[i], ...patch };
        return { days: p.days };
      }
    }
  });
}

function updateDay(programId: string, dayId: string, patch: Partial<ProgramDay>) {
  return mutateProgram(programId, (p) => {
    const d = p.days.find((x) => x.id === dayId);
    if (!d) return;
    Object.assign(d, patch);
    return { days: p.days };
  });
}

/** Renumber `order` after the day list changed (the rotation follows `order`). */
function renumber(days: ProgramDay[]): ProgramDay[] {
  return days.map((d, i) => ({ ...d, order: i }));
}

function addDay(programId: string, kind: "lift" | "rest") {
  return mutateProgram(programId, (p) => {
    const sorted = [...p.days].sort((a, b) => a.order - b.order);
    return { days: [...sorted, blankDay(kind, sorted.length, uuid)] };
  });
}

function moveDay(programId: string, dayId: string, dir: -1 | 1) {
  return mutateProgram(programId, (p) => {
    const sorted = [...p.days].sort((a, b) => a.order - b.order);
    const i = sorted.findIndex((d) => d.id === dayId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return;
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
    return { days: renumber(sorted) };
  });
}

async function removeDay(programId: string, day: ProgramDay) {
  await mutateProgram(programId, (p) => ({ days: renumber([...p.days].sort((a, b) => a.order - b.order).filter((d) => d.id !== day.id)) }));
  toast.info(`${day.name} removed`, {
    action: {
      label: "Undo",
      onClick: () =>
        void mutateProgram(programId, (p) => {
          if (p.days.some((d) => d.id === day.id)) return;
          const sorted = [...p.days].sort((a, b) => a.order - b.order);
          sorted.splice(Math.min(day.order, sorted.length), 0, day);
          return { days: renumber(sorted) };
        }),
    },
  });
}

export function ProgramEditor() {
  const program = useActiveProgram();
  const recs = usePendingRecommendations();
  const unit = useUnit();
  const [picker, setPicker] = React.useState(false);

  if (program === undefined) return <Skeleton className="h-96" />;
  if (program === null) {
    return (
      <div className="space-y-5">
        <PageHeader title="Programme" />
        <NoProgrammeState />
      </div>
    );
  }
  const days = [...program.days].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Programme"
        subtitle={program.name}
        actions={<Button variant="secondary" onClick={() => setPicker(true)}><LayoutGrid className="h-4 w-4" /> Change split</Button>}
      />
      <SplitPickerSheet open={picker} onOpenChange={setPicker} />

      {recs && recs.length > 0 && (
        <Card id="recommendations" className="scroll-mt-20">
          <CardTitle>Pending recommendations</CardTitle>
          <div className="space-y-2.5">{recs.map((r) => <RecommendationCard key={r.id} rec={r} />)}</div>
        </Card>
      )}

      <div className="space-y-3">
        {days.length === 0 && <EmptyState title="No days yet" />}
        {days.map((d, i) => (
          <DayEditor key={d.id} program={program} day={d} unit={unit} first={i === 0} last={i === days.length - 1} />
        ))}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={() => void addDay(program.id, "lift")}><Plus className="h-4 w-4" /> Add training day</Button>
          <Button variant="ghost" onClick={() => void addDay(program.id, "rest")}><BedDouble className="h-4 w-4" /> Add rest day</Button>
        </div>
      </div>

      <Section
        icon={<Settings2 className="h-4 w-4" />}
        title="Block settings"
        meta={`${program.weeks} weeks · deload wk ${program.deloadWeek ?? "–"}`}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <DraftLine value={program.name} saveKey={`prog:${program.id}:name`} onCommit={(v) => mutateProgram(program.id, () => ({ name: v }))} className={inputClass} />
          </Field>
          <Field label="Start date">
            <input
              type="date"
              value={program.startDate}
              onChange={(e) => e.target.value && void mutateProgram(program.id, () => ({ startDate: e.target.value }))}
              className={inputClass}
            />
          </Field>
          <Field label="Weeks">
            <DraftNumber value={program.weeks} decimals={false} saveKey={`prog:${program.id}:weeks`} onCommit={(v) => mutateProgram(program.id, (p) => (v && v > 0 ? resizeBlock(p, v) : undefined))} />
          </Field>
          <Field label="Deload week">
            <DraftNumber value={program.deloadWeek} decimals={false} saveKey={`prog:${program.id}:deload`} onCommit={(v) => mutateProgram(program.id, (p) => (v && v > 0 ? { deloadWeek: Math.min(v, p.weeks) } : undefined))} />
          </Field>
        </div>
        <div className="mt-3">
          <span className="mb-1.5 block text-xs font-medium text-muted">Calibration weeks</span>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: program.weeks }, (_, i) => i + 1).map((w) => {
              const on = program.calibrationWeeks.includes(w);
              return (
                <button
                  key={w}
                  onClick={() => void mutateProgram(program.id, (p) => ({ calibrationWeeks: on ? p.calibrationWeeks.filter((x) => x !== w) : [...p.calibrationWeeks, w].sort((a, b) => a - b) }))}
                  className={cn("h-10 min-w-10 rounded-lg border px-2 text-sm font-semibold", on ? "border-info/50 bg-info/15 text-info" : "border-line text-muted hover:text-ink")}
                  aria-pressed={on}
                  aria-label={`Week ${w} calibration`}
                >
                  {w}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section icon={<ScrollText className="h-4 w-4" />} title="Rules" meta={`${program.rules.length}`}>
        <ol className="space-y-2">
          {program.rules.map((r, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="tnum mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/6 text-[11px] font-bold text-muted">{i + 1}</span>
              <span className="text-ink">{r}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Changelog program={program} />
    </div>
  );
}

/** Collapsed-by-default card for rarely changed settings. */
function Section({ icon, title, meta, children }: { icon: React.ReactNode; title: string; meta?: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Card className="p-0 sm:p-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-elevated text-muted">{icon}</span>
        <span className="min-w-0 flex-1 font-semibold text-ink">{title}</span>
        {meta && <span className="tnum shrink-0 text-xs text-muted">{meta}</span>}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="border-t border-line/50 p-4 sm:p-5">{children}</div>
      </Collapse>
    </Card>
  );
}

function Changelog({ program }: { program: Program }) {
  const exMap = useExerciseMap();
  const unit = useUnit();
  const tz = useTz();
  const list = [...(program.changelog ?? [])].reverse();
  return (
    <Section icon={<History className="h-4 w-4" />} title="Change log" meta={`${list.length}`}>
      {list.length === 0 ? (
        <p className="text-sm text-muted">No changes yet</p>
      ) : (
        <ul className="divide-y divide-line/50">
          {list.slice(0, 30).map((c, i) => {
            const lt = exerciseLoadType(exMap.get(c.exerciseId), c.exerciseId);
            return (
              <li key={i} className="py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{exName(exMap, c.exerciseId)}</span>
                  <span className="text-xs text-muted">{formatDateTime(c.at, tz)}</span>
                </div>
                <div className="tnum text-muted">{fmtLoad(c.from, unit, lt)} → <span className="text-ink">{fmtLoad(c.to, unit, lt)}</span></div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function DayEditor({ program, day, unit, first, last }: {
  program: Program; day: ProgramDay; unit: WeightUnit; first: boolean; last: boolean;
}) {
  // Exercises are always listed; `open` only reveals the day's name / focus / notes fields.
  const [open, setOpen] = React.useState(false);
  const [picker, setPicker] = React.useState(false);

  const addExercise = async (exerciseId: string) => {
    const ex = await getExercise(exerciseId);
    const progression: ProgressionKind = ex?.loadType === "assisted" ? "assisted" : ex?.loadType === "bodyweight" ? "none" : "double";
    const pe: ProgramExercise = {
      id: uuid(), exerciseId, role: "accessory", progression, sets: 3, repMin: 8, repMax: 12,
      backoffSets: null, backoffRepMin: null, backoffRepMax: null, targetRir: 2, startWeight: null, backoffStartWeight: null,
      increment: null, restSec: null, perSide: false, notes: "",
    };
    await mutateProgram(program.id, (p) => {
      const d = p.days.find((x) => x.id === day.id);
      if (!d) return;
      d.exercises.push(pe);
      return { days: p.days };
    });
    toast.success("Exercise added");
  };

  const move = (i: number, dir: -1 | 1) =>
    mutateProgram(program.id, (p) => {
      const d = p.days.find((x) => x.id === day.id);
      if (!d) return;
      const j = i + dir;
      if (j < 0 || j >= d.exercises.length) return;
      [d.exercises[i], d.exercises[j]] = [d.exercises[j], d.exercises[i]];
      return { days: p.days };
    });

  const remove = async (pe: ProgramExercise, i: number) => {
    await mutateProgram(program.id, (p) => {
      const d = p.days.find((x) => x.id === day.id);
      if (!d) return;
      d.exercises = d.exercises.filter((e) => e.id !== pe.id);
      return { days: p.days };
    });
    toast.info("Exercise removed", {
      action: {
        label: "Undo",
        onClick: () =>
          void mutateProgram(program.id, (p) => {
            const d = p.days.find((x) => x.id === day.id);
            if (!d || d.exercises.some((e) => e.id === pe.id)) return;
            d.exercises.splice(Math.min(i, d.exercises.length), 0, pe);
            return { days: p.days };
          }),
      },
    });
  };

  return (
    <Card>
      <div className="flex items-center gap-1">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span className="tnum grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-sm font-bold text-peach">{day.order + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-lg font-bold">{day.name}</span>
              {day.kind === "rest" && <Badge tone="info">Rest</Badge>}
            </div>
            <div className="text-sm text-muted">{[day.focus, day.kind === "lift" ? `${day.exercises.length} exercises` : ""].filter(Boolean).join(" · ")}</div>
          </div>
        </button>
        <Menu
          trigger={<button className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink" aria-label={`${day.name} day options`}><MoreVertical className="h-4 w-4" /></button>}
          items={[
            { label: open ? "Hide details" : "Edit details", icon: <Pencil className="h-4 w-4" />, onSelect: () => setOpen((v) => !v) },
            { label: "Move day up", icon: <ArrowUp className="h-4 w-4" />, disabled: first, onSelect: () => void moveDay(program.id, day.id, -1) },
            { label: "Move day down", icon: <ArrowDown className="h-4 w-4" />, disabled: last, onSelect: () => void moveDay(program.id, day.id, 1) },
            "separator",
            { label: "Remove day", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void removeDay(program.id, day) },
          ]}
        />
      </div>

      <Collapse open={open}>
        <div className="mt-4 space-y-3 rounded-xl border border-line/60 bg-bg/30 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Day name">
              <DraftLine value={day.name} saveKey={`day:${day.id}:name`} onCommit={(v) => updateDay(program.id, day.id, { name: v })} className={inputClass} />
            </Field>
            <Field label="Focus">
              <DraftLine value={day.focus} saveKey={`day:${day.id}:focus`} onCommit={(v) => updateDay(program.id, day.id, { focus: v })} className={inputClass} />
            </Field>
          </div>
          <Field label="Day notes">
            <DraftText value={day.notes} saveKey={`day:${day.id}:notes`} onCommit={(v) => updateDay(program.id, day.id, { notes: v })} className="min-h-14 text-sm" />
          </Field>
        </div>
      </Collapse>

      {day.kind === "lift" && (
        <div className="mt-3 space-y-2">
              <ul className="space-y-2">
                {day.exercises.map((pe, i) => (
                  <PeEditor
                    key={pe.id}
                    programId={program.id}
                    pe={pe}
                    unit={unit}
                    first={i === 0}
                    last={i === day.exercises.length - 1}
                    onMove={(dir) => void move(i, dir)}
                    onRemove={() => void remove(pe, i)}
                  />
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setPicker(true)}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line/70 text-sm font-semibold text-muted transition-colors hover:border-muted hover:text-ink"
              >
                <Plus className="h-4 w-4" /> Add exercise
              </button>
              <ExercisePicker open={picker} onOpenChange={setPicker} title={`Add to ${day.name}`} onPick={(id) => { setPicker(false); void addExercise(id); }} />
        </div>
      )}
      {day.kind === "rest" && day.notes && !open && <p className="mt-2 text-sm text-muted">{day.notes}</p>}
    </Card>
  );
}

function PeEditor({ programId, pe, unit, first, last, onMove, onRemove }: {
  programId: string; pe: ProgramExercise; unit: WeightUnit; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void; onRemove: () => void;
}) {
  const exMap = useExerciseMap();
  const [open, setOpen] = React.useState(false);
  const lt = exerciseLoadType(exMap.get(pe.exerciseId), pe.exerciseId);
  const sfx = loadSuffix(lt);
  const u = `${unit}${sfx ? ` ${sfx}` : ""}`;
  const pending = useLiveQuery(async () => (await getDb().recommendations.where("programExerciseId").equals(pe.id).toArray()).filter((r) => !r.deletedAt && r.status === "pending").length, [pe.id]);
  const set = (patch: Partial<ProgramExercise>) => updatePe(programId, pe.id, patch);
  const kgField = (field: "startWeight" | "backoffStartWeight" | "increment", label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <DraftNumber
        value={pe[field] === null ? null : round(kgTo(pe[field]!, unit), 2)}
        saveKey={`pe:${pe.id}:${field}`}
        onCommit={(v) => set({ [field]: v === null ? null : round(toKg(v, unit), 3) })}
        placeholder={field === "startWeight" ? "calibrate" : field === "increment" ? "next load" : "auto"}
      />
    </Field>
  );
  const intField = (field: "sets" | "repMin" | "repMax" | "backoffSets" | "backoffRepMin" | "backoffRepMax" | "restSec", label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <DraftNumber
        value={pe[field]}
        decimals={false}
        saveKey={`pe:${pe.id}:${field}`}
        onCommit={(v) => set(field === "sets" ? (v && v > 0 ? { sets: v } : {}) : { [field]: v })}
        placeholder={field === "restSec" ? "default" : "–"}
      />
    </Field>
  );

  const summary = pe.role === "main"
    ? `Top ${fmtRange(pe.repMin, pe.repMax)} + ${pe.backoffSets ?? 0} × ${fmtRange(pe.backoffRepMin, pe.backoffRepMax)} @ ${pe.targetRir ?? "–"} RIR`
    : `${pe.sets} × ${fmtRange(pe.repMin, pe.repMax)} @ ${pe.targetRir ?? "–"} RIR`;

  return (
    <li className="rounded-xl border border-line/70 bg-bg/40">
      <div className="flex items-center gap-3 p-2.5">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <ExerciseThumb exerciseId={pe.exerciseId} size={44} className="shrink-0 rounded-lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="font-semibold leading-snug text-ink">{exName(exMap, pe.exerciseId)}</span>
              {pe.role === "main" && <Badge tone="accent">Main</Badge>}
              {!!pending && <Badge tone="good">{pending} rec</Badge>}
            </div>
            <div className="tnum truncate text-xs text-muted">
              {summary} · {pe.startWeight === null ? (pe.progression === "none" ? "no load" : "calibrate") : fmtLoad(pe.startWeight, unit, lt)}
            </div>
          </div>
        </button>
        <Menu
          trigger={<button className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink" aria-label={`${exName(exMap, pe.exerciseId)} options`}><MoreVertical className="h-4 w-4" /></button>}
          items={[
            { label: "Move up", icon: <ArrowUp className="h-4 w-4" />, disabled: first, onSelect: () => onMove(-1) },
            { label: "Move down", icon: <ArrowDown className="h-4 w-4" />, disabled: last, onSelect: () => onMove(1) },
            "separator",
            { label: "Remove", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: onRemove },
          ]}
        />
      </div>
      {open && (
        <div className="space-y-3 border-t border-line/60 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              size="sm"
              value={pe.role}
              onChange={(v) => void set(v === "main" ? { role: "main", progression: "topset", sets: 1, backoffSets: pe.backoffSets ?? 2, backoffRepMin: pe.backoffRepMin ?? pe.repMin, backoffRepMax: pe.backoffRepMax ?? pe.repMax } : { role: "accessory", progression: pe.progression === "topset" ? "double" : pe.progression, sets: Math.max(pe.sets, 2) })}
              options={[{ value: "main", label: "Main lift" }, { value: "accessory", label: "Accessory" }]}
            />
            <div className="w-44">
              <NativeSelect value={pe.progression} onChange={(e) => void set({ progression: e.target.value as ProgressionKind })} aria-label="Progression">
                <option value="topset">Top set + back-offs</option>
                <option value="double">Double progression</option>
                <option value="assisted">Assisted (less = harder)</option>
                <option value="none">No load progression</option>
              </NativeSelect>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {pe.role === "accessory" && intField("sets", "Sets")}
            {intField("repMin", pe.role === "main" ? "Top min reps" : "Min reps")}
            {intField("repMax", pe.role === "main" ? "Top max reps" : "Max reps")}
            <Field label="Target RIR">
              <DraftNumber value={pe.targetRir} saveKey={`pe:${pe.id}:rir`} onCommit={(v) => set({ targetRir: v })} placeholder="–" />
            </Field>
            {pe.role === "main" && intField("backoffSets", "Back-off sets")}
            {pe.role === "main" && intField("backoffRepMin", "Back-off min")}
            {pe.role === "main" && intField("backoffRepMax", "Back-off max")}
            {kgField("startWeight", pe.role === "main" ? `Top set (${u})` : `Weight (${u})`)}
            {pe.role === "main" && kgField("backoffStartWeight", `Back-off (${u})`)}
            {kgField("increment", `Increment (${unit})`)}
            {intField("restSec", "Rest (s)")}
          </div>
          <label className="flex items-center gap-3 text-sm text-ink">
            <Switch checked={pe.perSide} onCheckedChange={(v) => void set({ perSide: v })} label="Per side" />
            Per side / per leg
          </label>
          <Field label="Notes">
            <DraftText value={pe.notes} saveKey={`pe:${pe.id}:notes`} onCommit={(v) => set({ notes: v })} className="min-h-14 text-sm" />
          </Field>
        </div>
      )}
    </li>
  );
}
