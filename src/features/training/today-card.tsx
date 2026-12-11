"use client";
import * as React from "react";
import Link from "next/link";
import { BedDouble, Check, CheckCircle2, ChevronDown, ChevronRight, Play, Plus, Sparkles } from "lucide-react";
import { MuscleMap } from "@/features/exercises/muscle-map";
import { ExerciseThumb } from "@/features/exercises/exercise-media";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { Badge, Button, Card, CardTitle, Collapse, Confirm, Skeleton, buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDateKey, formatDuration } from "@/lib/time";
import type { Program, ProgramDay } from "@/lib/types";
import { activeElapsed } from "@/lib/training/clock";
import { fmtMinutes } from "@/features/progress/format";
import { prescriptionSummary } from "@/lib/training/progression";
import { sortedDays, type RotationState } from "@/lib/training/rotation";
import { exName, useExerciseMap, useLiveSession, useNow, useRotation } from "./hooks";
import { NoProgrammeState } from "./split-picker";
import { logRestDay, useSelectedDay } from "./selection";


export function WeekBadges({ rotation, program }: { rotation: RotationState; program: Program }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rotation.notStarted ? (
        <Badge>Starts {formatDateKey(program.startDate)}</Badge>
      ) : rotation.finishedBlock ? (
        <Badge tone="info">Block finished</Badge>
      ) : (
        <Badge tone="accent">Week {rotation.week} of {program.weeks}</Badge>
      )}
      {rotation.isCalibration && <Badge tone="info">Calibration</Badge>}
      {rotation.isDeload && <Badge tone="warn">Deload</Badge>}
    </div>
  );
}

/** Compact list of a day's exercises (or the rest-day note). */
export function DayPreview({ day, limit, flags }: { day: ProgramDay; limit?: number; flags?: { isCalibration: boolean; isDeload: boolean } }) {
  const exMap = useExerciseMap();
  if (day.kind === "rest") return <p className="text-sm text-muted">{day.notes || "No lifting today."}</p>;
  if (day.exercises.length === 0) {
    return (
      <p className="text-sm text-muted">
        No exercises yet. <Link href="/training/program" className="font-semibold text-peach hover:underline">Edit programme</Link>
      </p>
    );
  }
  const list = limit ? day.exercises.slice(0, limit) : day.exercises;
  return (
    <ul className="space-y-2">
      {list.map((e) => (
        <li key={e.id} className="flex items-center gap-3 rounded-xl bg-elevated px-3 py-3 text-sm">
          <ExerciseThumb exerciseId={e.exerciseId} exercise={exMap.get(e.exerciseId)} size={44} />
          <span className="min-w-0 flex-1 font-semibold text-ink">
            {exName(exMap, e.exerciseId)}
            {e.role === "main" && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wider text-peach">main</span>}
          </span>
          <span className="tnum shrink-0 text-xs text-muted">
            {prescriptionSummary(e, flags ?? { isCalibration: false, isDeload: false })}
          </span>
        </li>
      ))}
      {limit && day.exercises.length > limit && <li className="py-2 text-xs text-muted">+{day.exercises.length - limit} more</li>}
    </ul>
  );
}

/**
 * Day chooser: every programme day is a button. The sequence pick is only a "Suggested" mark.
 * `selectedId` is the day the user picked (or the suggestion).
 */
export function DayChooser({ program, rotation, selectedId, onSelect, className }: {
  program: Program;
  rotation: RotationState;
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const days = sortedDays(program);
  const lastDone = new Map(rotation.strip.filter((s) => s.dateKey).map((s) => [s.day.id, s.dateKey!]));
  return (
    // Columns follow the card's own width (not the viewport): seven tiles only when each has room for "Active rest".
    <div className={cn("@container", className)}>
      <div className="grid grid-cols-4 gap-1.5 @[40rem]:grid-cols-7" role="radiogroup" aria-label="Choose a session">
        {days.map((day) => {
          const sel = day.id === selectedId;
          const suggested = day.id === rotation.next?.id;
          const done = lastDone.get(day.id);
          return (
            <button
              key={day.id}
              role="radio"
              aria-checked={sel}
              onClick={() => onSelect(day.id)}
              className={cn(
                "relative flex min-h-[4.25rem] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors active:scale-[0.97]",
                sel ? "border-peach bg-peach text-bg [&_span]:text-bg" : "border-line/60 bg-bg/30 hover:border-muted/60 hover:bg-white/5",
              )}
              aria-label={`${day.name}${suggested ? ", suggested" : ""}${done ? `, last done ${formatDateKey(done)}` : ""}`}
            >
              <span className={cn("grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold", sel ? "bg-peach text-bg" : done ? "bg-good/20 text-good" : "bg-white/6 text-muted")}>
                {day.kind === "rest" ? <BedDouble className="h-3.5 w-3.5" /> : done && !sel ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : day.order + 1}
              </span>
              <span className="line-clamp-3 w-full text-balance break-words text-[11px] font-semibold leading-tight text-ink sm:text-xs">{day.name}</span>
              {suggested ? (
                <span className="flex max-w-full items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide text-peach"><Sparkles className="h-2.5 w-2.5 shrink-0 @max-[22rem]:hidden" />Suggested</span>
              ) : (
                <span className="w-full truncate text-[9px] text-muted">{done ? formatDateKey(done, { day: "numeric", month: "short" }) : " "}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Change day" disclosure around the chooser, so the suggested day stays the focus. */
export function DayChooserToggle({ children, suggestedName, offSequence, onReset, needsChoice = false }: {
  children: React.ReactNode;
  suggestedName?: string;
  offSequence: boolean;
  onReset: () => void;
  needsChoice?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <div className="flex min-h-10 items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={needsChoice ? buttonClass("primary", "md") : "-ml-2 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted transition-colors hover:bg-white/5 hover:text-ink"}
        >
          {needsChoice ? "Choose day" : "Change day"}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </button>
        {offSequence && suggestedName && (
          <button type="button" onClick={onReset} className="inline-flex h-10 min-w-0 items-center gap-1 rounded-lg px-2 text-xs text-muted hover:text-ink">
            <Sparkles className="h-3 w-3 shrink-0 text-peach" />
            <span className="truncate">Back to {suggestedName}</span>
          </button>
        )}
      </div>
      <Collapse open={open}>
        <div className="pt-2">{children}</div>
      </Collapse>
    </div>
  );
}

/** Today's session card (training page + Home): choose any day, start it, or log rest. */
export function TodayCard({ className, compact }: { className?: string; compact?: boolean }) {
  const { program, rotation, today } = useRotation();
  const live = useLiveSession();
  const exMap = useExerciseMap();
  const now = useNow(1000, !!live);
  const [picked, setPicked] = useSelectedDay();
  const [restAsk, setRestAsk] = React.useState(false);

  const finished = useLiveQuery(async () => {
    if (!compact || live) return null;
    const db = getDb();
    const rows = await db.sessions.where("dateKey").equals(today).toArray();
    const session = rows.filter(s => !s.deletedAt && s.status === "completed").sort((a,b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""))[0];
    if (!session) return null;
    const sets = await db.sets.where("sessionId").equals(session.id).toArray();
    return { session, count: sets.filter(s => !s.deletedAt && s.completedAt && s.kind !== "warmup").length };
  }, [compact, live?.id, today]);
  const current = useLiveQuery(async () => {
    if (!live?.currentExerciseId) return null;
    const db = getDb();
    const exercise = await db.sessionExercises.get(live.currentExerciseId);
    if (!exercise) return null;
    const sets = (await db.sets.where("sessionId").equals(live.id).toArray())
      .filter(s => !s.deletedAt && s.workoutExerciseId === exercise.id && s.kind !== "warmup").sort((a,b) => a.order-b.order);
    const next = sets.findIndex(s => !s.completedAt);
    return { exerciseId: exercise.exerciseId, label: next < 0 ? "Sets complete" : "Set " + (next + 1) + " of " + sets.length };
  }, [live?.id, live?.currentExerciseId]);

  if (live) {
    return (
      <Card className={cn("overflow-hidden p-0 sm:p-0", className)}>
        <div className="bg-sheet p-5 sm:p-6">
          <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Current workout</div>
          <h2 className="relative mt-2 text-balance text-3xl font-bold tracking-tight sm:text-5xl">{current ? exName(exMap, current.exerciseId) : live.name}</h2>
          {current && <p className="mt-2 text-good">{live.name} · {current.label}</p>}
          <p className="mt-0.5 text-sm text-muted">{live.status === "interrupted" ? "Interrupted" : live.status === "paused" ? "Paused" : "In progress"}</p>
        </div>
        <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
          <span className="tnum text-3xl font-bold">{formatDuration(activeElapsed(live, now))}</span>
          <Link href="/training/workout" className={buttonClass("primary", "lg")}>
            <Play className="h-5 w-5" /> Resume
          </Link>
        </div>
      </Card>
    );
  }

  if (finished && !live) {
    return (
      <Card className={className}>
        <div className="flex items-center gap-2 text-xs font-semibold text-lavender">
          <span className="grid size-7 place-items-center rounded-lg bg-plum text-peach"><Check className="size-4" /></span>
          Workout completed
        </div>
        <h2 className="mt-3 break-words text-[1.65rem] font-bold leading-tight tracking-tight sm:text-3xl">{finished.session.name}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4 border-t border-line/70 pt-3">
          <div><dt className="text-xs text-muted">Active time</dt><dd className="tnum mt-1 text-xl font-bold">{finished.session.activeMs > 0 && finished.session.activeMs < 60_000 ? formatDuration(finished.session.activeMs) : fmtMinutes(finished.session.activeMs / 60_000)}</dd></div>
          <div><dt className="text-xs text-muted">Sets logged</dt><dd className="tnum mt-1 text-xl font-bold">{finished.count}</dd></div>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link href={`/training/history/${finished.session.id}`} className={buttonClass("primary", "md", "w-full sm:w-auto")}>View workout</Link>
          <Link href="/training" className="hidden min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-lavender hover:bg-white/5 sm:inline-flex">
            Training <ChevronRight className="size-4" />
          </Link>
        </div>
      </Card>
    );
  }
  if (program === undefined || (program && !rotation)) return <Skeleton className={cn("h-48", className)} />;
  if (!program || !rotation) {
    return (
      <Card className={className}>
        <CardTitle>Today</CardTitle>
        <NoProgrammeState compact={compact} />
        <Link href="/training/workout?start=empty" className={buttonClass("ghost", "md", "mt-3 w-full")}>
          <Plus className="h-4 w-4" /> Empty workout
        </Link>
      </Card>
    );
  }
  const days = sortedDays(program);
  const suggested = rotation.next;
  const day = (picked && days.find((d) => d.id === picked)) || suggested;
  const offSequence = !!day && !!suggested && day.id !== suggested.id;
  const { doneToday, todaySession } = rotation;

  const chooser = (
    <DayChooser program={program} rotation={rotation} selectedId={day?.id ?? null} onSelect={(id) => setPicked(id === suggested?.id ? null : id)} />
  );

  const doRest = () => {
    if (day) void logRestDay(program, day, today);
  };

  return (
    <Card className={cn("overflow-hidden p-0 sm:p-0", className)}>
      <div className="bg-sheet p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Today</div>
            <h2 className="relative mt-2 text-balance break-words text-[1.75rem] font-bold tracking-tight">{day?.name ?? "Choose a workout"}</h2>
            <p className="tnum mt-1 text-sm text-muted">
              {day?.kind === "rest" ? "Active rest" : day ? [day.focus, `${day.exercises.length} exercise${day.exercises.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ") : "Pick a programme day or start an empty session."}
            </p>
          </div>
          <WeekBadges rotation={rotation} program={program} />
        </div>
        {doneToday && todaySession && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-good">
            <CheckCircle2 className="h-3.5 w-3.5" /> Done today: {days.find((d) => d.id === todaySession.programDayId)?.name ?? "a session"}
          </p>
        )}
      </div>
      <div className="@container space-y-4 p-4 sm:p-5">
        {day && compact && day.kind === "lift" && day.exercises.some((e) => e.role === "main") && (
          <p className="truncate text-sm text-muted">
            {day.exercises.filter((e) => e.role === "main").map((e) => exName(exMap, e.exerciseId)).join(", ")}
          </p>
        )}
        <div className="grid gap-2 @sm:flex">
          {day?.kind === "lift" && (
            <Link href={`/training/workout?start=program&day=${encodeURIComponent(day.id)}`} onClick={() => setPicked(null)} className={buttonClass("primary", "lg", "min-w-0 flex-1 whitespace-nowrap")}>
              <Play className="h-5 w-5 shrink-0" /> <span className="min-w-0 truncate">Start {day.name}</span>
            </Link>
          )}
          {day?.kind === "rest" && (
            <Button size="lg" className="flex-1" onClick={() => (doneToday ? setRestAsk(true) : doRest())}>
              <BedDouble className="h-5 w-5" /> Log rest day
            </Button>
          )}
          <Link href="/training/workout?start=empty" className={buttonClass("ghost", "lg", "whitespace-nowrap")}>
            <Plus className="h-5 w-5" /> Empty workout
          </Link>
        </div>
        <DayChooserToggle needsChoice={!day} suggestedName={suggested?.name} offSequence={offSequence} onReset={() => setPicked(null)}>
          {chooser}
        </DayChooserToggle>
        {day && !compact && <>
          {day.kind === "lift" && <MuscleMap legend={false} primary={day.exercises.flatMap(e => exMap.get(e.exerciseId)?.primaryMuscles ?? [])} secondary={day.exercises.flatMap(e => exMap.get(e.exerciseId)?.secondaryMuscles ?? [])} className="rounded-xl bg-bg/40 py-4 [--peach:var(--good)] [&_svg]:max-h-48" />}
          <DayPreview day={day} flags={rotation} />
        </>}
      </div>
      <Confirm
        open={restAsk}
        onOpenChange={setRestAsk}
        title="Already trained today"
        body="Log the rest day anyway?"
        confirmLabel="Log rest day"
        onConfirm={doRest}
      />
    </Card>
  );
}
