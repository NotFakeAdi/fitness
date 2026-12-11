"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDown, ArrowUp, Check, ChevronDown, Flame, Info, MoreVertical, NotebookPen, Plus, Timer, Trash2, Trophy, X,
} from "lucide-react";
import { Badge, Button, Collapse, Menu, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import type { Equipment, Exercise, LoadType, Settings, WeightUnit, WorkoutExercise, WorkoutSession, WorkoutSet } from "@/lib/types";
import { activeElapsed } from "@/lib/training/clock";
import { loadKindFor, plateModeFor } from "@/lib/training/loads";
import {
  addSet, completeSet, exerciseHistory, exerciseLoadType, moveSessionExercise, removeSessionExercise, removeSet,
  restoreSessionExercise, uncompleteSet,
} from "@/lib/training/ops";
import { prescribe, type LoggedSet } from "@/lib/training/progression";
import { ExerciseThumb } from "@/features/exercises/exercise-media";
import { DraftNumber, DraftText } from "./draft-input";
import { exName, fmtLoad, fmtRange, loadSuffix } from "./hooks";
import { flush, schedule } from "./persist";
import { PlateCalculator } from "./plate-calculator";
import { primeAudio } from "./timer-feedback";

const KIND_LABEL: Record<WorkoutSet["kind"], string> = { warmup: "Warm-up", top: "Top", backoff: "Back-off", working: "Working" };

function haptic(settings: Settings | undefined, pattern: number | number[] = 12) {
  if (settings?.rest.vibrate && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
}

/** Label per set: W, Top, B1, B2, 1, 2, 3 ... */
function setLabels(sets: WorkoutSet[]) {
  const counters: Record<string, number> = {};
  return sets.map((s) => {
    counters[s.kind] = (counters[s.kind] ?? 0) + 1;
    const i = counters[s.kind];
    if (s.kind === "warmup") return { short: "W", index: i };
    if (s.kind === "top") return { short: "Top", index: i };
    if (s.kind === "backoff") return { short: `B${i}`, index: i };
    return { short: String(i), index: i };
  });
}

function summary(sets: WorkoutSet[]) {
  const top = sets.filter((s) => s.kind === "top");
  const bo = sets.filter((s) => s.kind === "backoff");
  const wk = sets.filter((s) => s.kind === "working");
  const rir = (s?: WorkoutSet) => (s?.targetRir !== null && s?.targetRir !== undefined ? ` @ ${fmtNum(s.targetRir)} RIR` : "");
  const parts: string[] = [];
  if (top.length) parts.push(`Top ${fmtRange(top[0].targetRepMin, top[0].targetRepMax)}${rir(top[0])}`);
  if (bo.length) parts.push(`${bo.length} back-off${bo.length > 1 ? "s" : ""} ${fmtRange(bo[0].targetRepMin, bo[0].targetRepMax)}${rir(bo[0])}`);
  if (wk.length) parts.push(`${wk.length} × ${fmtRange(wk[0].targetRepMin, wk[0].targetRepMax)}${rir(wk[0])}`);
  return parts.join(" · ");
}

export function ExerciseCard({
  we, sets, session, index, count, isCurrent, exMap, unit, settings,
}: {
  we: WorkoutExercise;
  sets: WorkoutSet[];
  session: WorkoutSession;
  index: number;
  count: number;
  isCurrent: boolean;
  exMap: Map<string, Exercise>;
  unit: WeightUnit;
  settings: Settings | undefined;
}) {
  const ex = exMap.get(we.exerciseId);
  const name = exName(exMap, we.exerciseId);
  const loadType = exerciseLoadType(ex, we.exerciseId);
  const loadKind = loadKindFor(ex, we.exerciseId);
  // While the library loads, infer from the id so a dumbbell row never flashes the plate calculator.
  const equipment: Equipment = ex?.equipment ?? (loadKind === "barbell" ? "barbell" : loadKind === "smith" ? "smith" : "other");
  const noLoad = we.prescription?.progression === "none" || loadType === "bodyweight";
  const showRir = settings?.training.showRirInput ?? true;
  const showPrev = settings?.training.showPrevious ?? true;
  const [notesOpen, setNotesOpen] = React.useState(!!we.notes);
  const [coachOpen, setCoachOpen] = React.useState(false);
  const [timing, setTiming] = React.useState<{ setId: string; activeMs: number } | null>(null);
  const router = useRouter();

  const history = useLiveQuery(() => exerciseHistory(we.exerciseId, { excludeSessionId: session.id }), [we.exerciseId, session.id]);
  const prev = history?.[0] ?? null;

  const rxNote = we.prescription ? prescribe(we.prescription, { loadKind, isCalibration: session.isCalibration, isDeload: session.isDeload }).note : null;
  const calibrating = !!we.prescription && we.prescription.startWeight === null && !noLoad;

  const labels = setLabels(sets);
  const prevFor = (s: WorkoutSet, i: number): LoggedSet | null => {
    if (!prev) return null;
    const same = prev.sets.filter((p) => p.kind === s.kind && p.completed);
    const fallback = prev.sets.filter((p) => p.kind !== "warmup" && p.completed);
    return same[labels[i].index - 1] ?? (s.kind === "warmup" ? null : fallback[labels[i].index - 1] ?? null);
  };
  const doneCount = sets.filter((s) => s.completedAt && s.kind !== "warmup").length;
  const workCount = sets.filter((s) => s.kind !== "warmup").length;

  const setCurrent = () => {
    if (!isCurrent) void repo.update("sessions", session.id, { currentExerciseId: we.id });
  };

  const onComplete = async (s: WorkoutSet, i: number, completedAt: number) => {
    primeAudio(); // still inside the tap: unlocks audio for the rest-over chime
    const durationSec = timing?.setId === s.id
      ? (activeElapsed(session, completedAt) - timing.activeMs) / 1000
      : undefined;
    await Promise.all(["w", "r", "i"].map((f) => flush(`${s.id}:${f}`)));
    if (s.completedAt) {
      await uncompleteSet(s.id);
      return;
    }
    const fresh = (await getDb().sets.get(s.id)) ?? s;
    const p = prevFor(s, i);
    const weight = fresh.weight ?? s.targetWeight ?? p?.weight ?? null;
    const inRange = (r: number | null | undefined) => r != null && (s.targetRepMin === null || r >= s.targetRepMin) && (s.targetRepMax === null || r <= s.targetRepMax);
    const reps = fresh.reps ?? (p && p.weight === weight && inRange(p.reps) ? p.reps : s.targetRepMin ?? p?.reps ?? null);
    const rir = fresh.rir ?? (showRir ? s.targetRir ?? null : null);
    if (reps === null) {
      toast.error("Enter reps first");
      return;
    }
    if (weight === null && !noLoad) {
      toast.error(calibrating ? "Enter the weight you used" : "Enter the weight first");
      return;
    }
    const res = await completeSet(s.id, { weight, reps, rir, durationSec });
    if (res && timing?.setId === s.id) setTiming(null);
    haptic(settings);
    if (res?.prs.length) {
      haptic(settings, [20, 60, 30]);
      toast.success(`New PR · ${name}`, { body: res.prs.map((h) => `${h.label}${h.kind === "reps" ? `: ${h.value} reps` : h.kind === "e1rm" ? `: ${fmtLoad(h.value, unit)}` : `: ${fmtLoad(h.value, unit, loadType)}`}`).join(" · ") });
    }
  };

  const onRemoveSet = async (s: WorkoutSet) => {
    await removeSet(s.id);
    toast.info("Set removed", { action: { label: "Undo", onClick: () => void repo.restore("sets", s.id) } });
  };

  const onRemoveExercise = async () => {
    const setIds = sets.map((s) => s.id);
    await removeSessionExercise(we.id);
    toast.info(`${name} removed`, { action: { label: "Undo", onClick: () => void restoreSessionExercise(we.id, setIds) } });
  };

  const nextIndex = sets.findIndex(set => !set.completedAt);
  const sfx = loadSuffix(loadType);
  const gridCols = showRir ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.75rem_3.5rem]" : "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.5rem]";

  return (
    <motion.section
      layout="position"
      id={`we-${we.id}`}
      className={cn(
        "scroll-mt-40 rounded-2xl border bg-surface/90 p-3 shadow-[var(--shadow-card)] transition-colors sm:p-4",
        isCurrent ? "border-peach/60 ring-1 ring-peach/25" : "border-line/70",
      )}
      aria-label={name}
    >
      <header className="flex items-center gap-3">
        <button onClick={setCurrent} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Focus ${name}`}>
          <ExerciseThumb exerciseId={we.exerciseId} size={48} className="shrink-0 rounded-xl" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className={cn("truncate font-bold text-ink", isCurrent ? "text-xl tracking-tight" : "text-base")}>{name}</h2>
              {we.role === "main" && <Badge tone="accent">Main</Badge>}
            </div>
            <div className="mt-0.5 truncate text-xs text-muted">
              {summary(sets) || "No sets"} · {Math.round(we.restSec / 60 * 10) / 10} min rest
            </div>
          </div>
        </button>
        <span className="tnum shrink-0 text-xs font-semibold text-muted" aria-label={`${doneCount} of ${workCount} sets done`}>
          {doneCount}/{workCount}
        </span>
        <Menu
          trigger={
            <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label={`${name} options`}>
              <MoreVertical className="h-5 w-5" />
            </button>
          }
          items={[
            { label: "Move up", icon: <ArrowUp className="h-4 w-4" />, disabled: index === 0, onSelect: () => void moveSessionExercise(session.id, we.id, -1) },
            { label: "Move down", icon: <ArrowDown className="h-4 w-4" />, disabled: index === count - 1, onSelect: () => void moveSessionExercise(session.id, we.id, 1) },
            { label: "Add main set", icon: <Plus className="h-4 w-4" />, onSelect: () => void addSet(we.id, "working") },
            { label: "Add prep set", icon: <Flame className="h-4 w-4" />, onSelect: () => void addSet(we.id, "warmup") },
            { label: notesOpen ? "Hide notes" : "Notes", icon: <NotebookPen className="h-4 w-4" />, onSelect: () => setNotesOpen((v) => !v) },
            { label: "How to do it", icon: <Info className="h-4 w-4" />, onSelect: () => router.push(`/training/exercises/${we.exerciseId}`) },
            "separator",
            { label: "Remove exercise", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void onRemoveExercise() },
          ]}
        />
      </header>

      {(rxNote || we.prescription?.notes) && (
        <div className="mt-2 space-y-1">
          {rxNote && (
            <p className={cn("rounded-lg px-2.5 py-1.5 text-xs", calibrating ? "bg-info/10 text-info" : "bg-warn/10 text-warn")}>{rxNote}</p>
          )}
          {we.prescription?.notes && (
            <button onClick={() => setCoachOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-left text-xs text-muted hover:text-ink" aria-expanded={coachOpen}>
              <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", coachOpen && "rotate-180")} />
              <span className={cn(!coachOpen && "truncate")}>{we.prescription.notes}</span>
            </button>
          )}
        </div>
      )}

      <Collapse open={notesOpen}>
        <DraftText
          value={we.notes}
          saveKey={`we-notes:${we.id}`}
          onCommit={(v) => repo.update("sessionExercises", we.id, { notes: v })}
          placeholder="Notes"
          className="mt-2.5 min-h-16 text-sm"
          aria-label={`${name} notes`}
        />
      </Collapse>

      {sets.length > 0 && (
        <div className={cn("mt-3 grid items-end gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted", gridCols)} aria-hidden>
          <span>{unit}{sfx ? ` ${sfx}` : ""}</span>
          <span>Reps</span>
          {showRir && <span>RIR</span>}
          <span />
        </div>
      )}

      <ol className="mt-1.5 space-y-2">
        <AnimatePresence initial={false}>
          {sets.map((s, i) => (
            <SetRow
              key={s.id}
              set={s}
              label={labels[i].short}
              prev={showPrev ? prevFor(s, i) : null}
              unit={unit}
              loadType={loadType}
              equipment={equipment}
              noLoad={noLoad}
              calibrating={calibrating}
              showRir={showRir}
              isNext={isCurrent && i === nextIndex}
              gridCols={gridCols}
              onComplete={() => void onComplete(s, i, Date.now())}
              onRemove={() => void onRemoveSet(s)}
              onFocus={setCurrent}
            />
          ))}
        </AnimatePresence>
      </ol>

      {isCurrent && nextIndex >= 0 && session.status === "in_progress" && (
        timing?.setId === sets[nextIndex].id ? (
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
            <span role="status" className="flex items-center gap-1.5"><Timer className="size-4 text-lavender" /> Timing this set</span>
            <button type="button" className="min-h-10 rounded-lg px-2 hover:bg-white/5" onClick={() => setTiming(null)}>Cancel timing</button>
          </div>
        ) : (
          <button
            type="button"
            className="mt-2 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-lavender hover:bg-white/5"
            onClick={() => setTiming({ setId: sets[nextIndex].id, activeMs: activeElapsed(session, Date.now()) })}
          >
            <Timer className="size-4" /> Time next set
          </button>
        )
      )}
      {isCurrent && nextIndex >= 0 && (
        <button
          className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-peach text-lg font-bold text-bg active:scale-[0.99]"
          onClick={() => void onComplete(sets[nextIndex], nextIndex, Date.now())}
        >
          <Check className="h-5 w-5" strokeWidth={3} /> Complete set
        </button>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void addSet(we.id, "warmup")}>
          <Plus className="size-4" /> Add prep set
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => void addSet(we.id, "working")}>
          <Plus className="size-4" /> Add main set
        </Button>
      </div>
    </motion.section>
  );
}

function SetRow({
  set, label, prev, unit, loadType, equipment, noLoad, calibrating, showRir, isNext, gridCols, onComplete, onRemove, onFocus,
}: {
  set: WorkoutSet;
  label: string;
  prev: LoggedSet | null;
  unit: WeightUnit;
  loadType: LoadType;
  equipment: Equipment;
  noLoad: boolean;
  calibrating: boolean;
  showRir: boolean;
  isNext: boolean;
  gridCols: string;
  onComplete: () => void;
  onRemove: () => void;
  onFocus: () => void;
}) {
  const done = !!set.completedAt;
  const disp = (kg: number | null) => (kg === null ? null : round(kgTo(kg, unit), 2));
  const target =
    set.kind === "warmup"
      ? "Warm-up"
      : `${set.targetWeight !== null ? fmtLoad(set.targetWeight, unit, loadType) : calibrating ? "Calibrate" : noLoad ? "BW" : "–"} × ${fmtRange(set.targetRepMin, set.targetRepMax)}${set.targetRir !== null ? ` @ ${fmtNum(set.targetRir)}` : ""}`;
  // Barbell / Smith only. Writes through the same debounced key as the weight field, so a
  // half-typed value can't overwrite the calculator's weight a moment later.
  // Shown on the active set only, so the other rows stay quiet.
  const plates = isNext && !noLoad && plateModeFor(loadType, equipment) !== null;
  const useWeight = (kg: number) => {
    onFocus();
    schedule(`${set.id}:w`, () => repo.update("sets", set.id, { weight: kg }));
    void flush(`${set.id}:w`);
  };
  const prevText = prev ? `${prev.weight !== null ? fmtNum(kgTo(prev.weight, unit), 2) : "BW"}×${prev.reps ?? "–"}${prev.rir !== null ? ` @${prev.rir}` : ""}` : null;

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18 }}
      className={cn(
        "overflow-hidden rounded-xl border px-2 pb-2 pt-1 transition-colors",
        done ? "border-good/30 bg-good/[0.07]" : isNext ? "border-peach/40 bg-peach/[0.05]" : "border-line/60 bg-bg/40",
      )}
    >
      <div className="flex min-h-9 items-center gap-2">
        <span
          className={cn(
            "inline-flex h-6 min-w-9 shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-bold",
            set.kind === "top" ? "bg-peach/15 text-peach" : set.kind === "backoff" ? "bg-rose/25 text-ink" : set.kind === "warmup" ? "bg-warn/12 text-warn" : "bg-white/6 text-muted",
          )}
          title={KIND_LABEL[set.kind]}
        >
          {label}
        </span>
        <span className="tnum min-w-0 flex-1 truncate text-xs text-muted" title={`Target ${target}`}>
          <span className="sr-only">{KIND_LABEL[set.kind]} set. Target </span>
          {target}
        </span>
        {prevText && (
          <span className="tnum shrink-0 text-[11px] text-muted/80" title="Previous session">
            <span className="sr-only">Previous session </span>Last {prevText}
          </span>
        )}
        <AnimatePresence>
          {set.isPr && (
            <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
              <Badge tone="accent"><Trophy className="h-3 w-3" /> PR</Badge>
            </motion.span>
          )}
        </AnimatePresence>
        {plates && (
          <PlateCalculator
            weightKg={set.weight ?? set.targetWeight ?? prev?.weight ?? null}
            loadType={loadType}
            equipment={equipment}
            onUse={useWeight}
            ariaLabel={`Plate calculator, set ${label}`}
            className="-mx-1"
          />
        )}
        <button onClick={onRemove} className="-mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted/70 hover:bg-white/5 hover:text-bad" aria-label={`Remove ${KIND_LABEL[set.kind]} set ${label}`}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className={cn("grid items-center gap-2", gridCols)}>
        <DraftNumber
          value={disp(set.weight)}
          saveKey={`${set.id}:w`}
          onCommit={(v) => repo.update("sets", set.id, { weight: v === null ? null : round(toKg(v, unit), 3) })}
          placeholder={set.targetWeight !== null ? String(disp(set.targetWeight)) : prev?.weight != null ? String(disp(prev.weight)) : noLoad ? "BW" : unit}
          className={cn("h-12 text-center text-lg font-semibold", done && "text-good")}
          aria-label={`Weight in ${unit}${loadType === "plates" ? " (plates only)" : loadType === "assisted" ? " (assistance)" : ""}, set ${label}`}
          onFocus={onFocus}
        />
        <DraftNumber
          value={set.reps}
          decimals={false}
          saveKey={`${set.id}:r`}
          onCommit={(v) => repo.update("sets", set.id, { reps: v })}
          placeholder={set.targetRepMin !== null ? fmtRange(set.targetRepMin, set.targetRepMax) : prev?.reps != null ? String(prev.reps) : "reps"}
          className={cn("h-12 px-1 text-center text-lg font-semibold placeholder:text-sm", done && "text-good")}
          aria-label={`Reps, set ${label}`}
          onFocus={onFocus}
        />
        {showRir && (
          <DraftNumber
            value={set.rir}
            saveKey={`${set.id}:i`}
            onCommit={(v) => repo.update("sets", set.id, { rir: v })}
            placeholder={set.targetRir !== null ? fmtNum(set.targetRir) : "RIR"}
            className="h-12 px-1 text-center text-base"
            aria-label={`Reps in reserve, set ${label}`}
            onFocus={onFocus}
          />
        )}
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={onComplete}
          className={cn(
            "grid h-12 w-full place-items-center rounded-xl border-2 transition-colors",
            done ? "border-good bg-good text-bg" : "border-line text-muted hover:border-peach hover:text-peach",
          )}
          aria-label={done ? `Mark set ${label} not done` : `Complete set ${label}`}
          aria-pressed={done}
        >
          <Check className="h-6 w-6" strokeWidth={3} />
        </motion.button>
      </div>
    </motion.li>
  );
}
