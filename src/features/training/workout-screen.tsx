"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { motion } from "motion/react";
import {
  ArrowLeft, BedDouble, CheckCircle2, Dumbbell, MoreHorizontal, NotebookPen, Pause, Play, Plus,
  ShieldAlert, Trash2, XCircle,
} from "lucide-react";
import { Badge, Button, Card, Confirm, EmptyState, Menu, Sheet, Skeleton, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { useSettings } from "@/lib/settings";
import { formatDuration, formatTime } from "@/lib/time";
import type { WorkoutSession } from "@/lib/types";
import { activeElapsed, pause, resume } from "@/lib/training/clock";
import {
  abandonWorkout, addExerciseToSession, deleteWorkout, exerciseLoadType, finishWorkout, restoreWorkout,
  startEmptyWorkout, startProgramWorkout, type FinishResult,
} from "@/lib/training/ops";
import { volumeOf } from "@/lib/training/stats";
import { ExercisePicker } from "@/features/exercises/exercise-picker";
import { DraftLine, DraftText } from "./draft-input";
import { ExerciseCard } from "./exercise-card";
import { FinishSummary } from "./finish-summary";
import { fmtVolume, useExerciseMap, useLiveSession, useNow, useRotation, useSessionLifecycle, useTz, useUnit } from "./hooks";
import { flushAll } from "./persist";
import { RestTimerDock } from "./rest-timer";
import { SafetyCareNote, SafetySheet, StopForSafetySheet } from "./safety";
import { DayChooser, DayPreview, ROTATION_NOTE, WeekBadges } from "./today-card";
import { logRestDay, useSelectedDay } from "./selection";
import { sortedDays } from "@/lib/training/rotation";

/**
 * /training/workout. Shows, in order of priority:
 *  1. the post-workout summary (right after Finish),
 *  2. the safety-stop screen (right after Stop for safety),
 *  3. the recovery screen for an interrupted session,
 *  4. the live logger,
 *  5. the start panel (any programme day, the rest day, or an empty workout).
 */
export function WorkoutScreen() {
  const live = useLiveSession();
  const [finished, setFinished] = React.useState<{ id: string; result: FinishResult | null } | null>(null);
  const [safetyStopped, setSafetyStopped] = React.useState(false);
  const [finishing, setFinishing] = React.useState(false);
  useSessionLifecycle(live?.id);

  // Finishing is owned here so the screen never flashes the start panel in between.
  const finish = async (id: string) => {
    setFinishing(true);
    try {
      await flushAll();
      const result = await finishWorkout(id);
      setFinished({ id, result });
    } finally {
      setFinishing(false);
    }
  };

  if (finished) return <FinishSummary sessionId={finished.id} result={finished.result} />;
  if (safetyStopped) return <SafetyStopped />;
  if (finishing || live === undefined) return <LoggerSkeleton />;
  if (live === null) return <StartPanel />;
  if (live.status === "interrupted") return <RecoveryScreen session={live} onFinish={() => finish(live.id)} />;
  return <Logger session={live} onFinish={() => finish(live.id)} onSafetyStop={() => setSafetyStopped(true)} />;
}

function LoggerSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
      <Skeleton className="h-64" />
    </div>
  );
}

// ------------------------------------------------------------------ start panel

type StartAction = { kind: "program"; dayId: string } | { kind: "empty" };

/**
 * Start panel: the user decides. Any programme day can be started (the sequence pick is only marked
 * "Suggested"), the rest day can be logged any time, and an empty custom workout is always available.
 * Training twice in one day only asks for confirmation.
 * URL: ?start=program&day=<dayId> | ?start=empty opens the flow straight away.
 */
function StartPanel() {
  const router = useRouter();
  const params = useSearchParams();
  const { program, rotation, today } = useRotation();
  const [picked, setPicked] = useSelectedDay();
  const [pending, setPending] = React.useState<StartAction | null>(null);
  const [alreadyAsk, setAlreadyAsk] = React.useState(false);
  const [safety, setSafety] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const request = (a: StartAction) => {
    setPending(a);
    if (rotation?.doneToday) setAlreadyAsk(true);
    else setSafety(true);
  };

  // Handle ?start= once the rotation is known (state set during render, not in an effect).
  const startParam = params.get("start");
  const dayParam = params.get("day");
  const [handledStart, setHandledStart] = React.useState<null | { pick: string | null }>(null);
  if (!handledStart && program !== undefined && (rotation || program === null) && (startParam === "program" || startParam === "empty")) {
    let pick: string | null = null;
    if (startParam === "empty") request({ kind: "empty" });
    else if (program && rotation) {
      const d = program.days.find((x) => x.id === dayParam) ?? rotation.next;
      if (d) {
        pick = d.id === rotation.next?.id ? null : d.id;
        if (d.kind === "lift") request({ kind: "program", dayId: d.id });
      }
    }
    setHandledStart({ pick });
  }
  React.useEffect(() => {
    if (!handledStart) return;
    setPicked(handledStart.pick); // external store: synced after render
    router.replace("/training/workout");
  }, [handledStart, router, setPicked]);

  if (program === undefined || (program && !rotation)) return <LoggerSkeleton />;

  const days = program ? sortedDays(program) : [];
  const suggested = rotation?.next ?? null;
  const day = (picked && days.find((d) => d.id === picked)) || suggested;

  const start = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const d = pending.kind === "program" ? days.find((x) => x.id === pending.dayId) : null;
      if (program && d) await startProgramWorkout(program, d, today);
      else await startEmptyWorkout(today);
      setPicked(null);
      setSafety(false);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const logRest = async () => {
    if (!program || !day) return;
    await logRestDay(program, day, today);
    router.push("/training");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/training" className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Back to training">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-bold tracking-tight">Start a workout</h1>
      </div>

      {program && rotation && day ? (
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="bg-gradient-to-br from-rose/35 via-plum/30 to-transparent p-4 sm:p-5">
            <WeekBadges rotation={rotation} program={program} />
            <h2 className="mt-3 text-2xl font-bold tracking-tight">{day.name}</h2>
            <p className="text-sm text-muted">{day.kind === "rest" ? "Active rest" : `${day.focus} · ${day.exercises.length} exercises`}</p>
            {rotation.doneToday && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-good">
                <CheckCircle2 className="h-3.5 w-3.5" /> You already logged a session today.
              </p>
            )}
            {suggested && day.id !== suggested.id && (
              <p className="mt-2 text-xs text-muted">
                Up next in sequence: <span className="font-semibold text-ink">{suggested.name}</span>{" "}
                <button onClick={() => setPicked(null)} className="font-semibold text-peach underline-offset-2 hover:underline">Back to suggested</button>
              </p>
            )}
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <DayChooser program={program} rotation={rotation} selectedId={day.id} onSelect={(id) => setPicked(id === suggested?.id ? null : id)} />
            <DayPreview day={day} />
            {day.kind === "rest" ? (
              <Button size="xl" className="w-full" onClick={() => { setPending(null); if (rotation.doneToday) setAlreadyAsk(true); else void logRest(); }}>
                <BedDouble className="h-5 w-5" /> Log rest day
              </Button>
            ) : (
              <Button size="xl" className="w-full" onClick={() => request({ kind: "program", dayId: day.id })}>
                <Play className="h-5 w-5" /> Start {day.name}
              </Button>
            )}
            <p className="text-xs text-muted">{ROTATION_NOTE}</p>
          </div>
        </Card>
      ) : (
        <EmptyState icon={<Dumbbell className="h-8 w-8" />} title="No programme" body="There is no active programme. You can still log a custom workout." />
      )}

      <Button variant="outline" size="lg" className="w-full" onClick={() => request({ kind: "empty" })}>
        <Plus className="h-5 w-5" /> Empty workout
      </Button>
      <p className="text-center text-xs text-muted">A blank custom session: name it and add any exercises. It does not change the suggested sequence.</p>

      <SafetySheet open={safety} onOpenChange={(v) => { setSafety(v); if (!v && !busy) setPending(null); }} onAcknowledge={start} busy={busy} />
      <Confirm
        open={alreadyAsk}
        onOpenChange={setAlreadyAsk}
        title="You already trained today"
        body={pending ? "Start another session anyway?" : "Log the rest day anyway?"}
        confirmLabel={pending ? "Start anyway" : "Log rest day"}
        onConfirm={() => {
          if (pending) setSafety(true);
          else void logRest();
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------------ recovery

function RecoveryScreen({ session, onFinish }: { session: WorkoutSession; onFinish: () => Promise<void> }) {
  const tz = useTz();
  const router = useRouter();
  const [discard, setDiscard] = React.useState(false);
  const [finish, setFinish] = React.useState(false);
  const sets = useLiveQuery(async () => (await getDb().sets.where("sessionId").equals(session.id).toArray()).filter((s) => !s.deletedAt && s.completedAt), [session.id]);
  const at = session.segmentStartedAt ?? session.lastSeenAt;

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col justify-center">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-warn/15 text-warn">
            <Pause className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold">Workout interrupted{at ? ` at ${formatTime(at, tz)}` : ""}</h1>
          <p className="mt-1 text-sm text-muted">
            {session.name} · {sets?.length ?? 0} sets logged · {formatDuration(session.activeMs)} active.
            The time away is not counted as training time.
          </p>
          <div className="mt-5 grid gap-2">
            <Button size="xl" onClick={() => void repo.update("sessions", session.id, resume(session, Date.now()))}>
              <Play className="h-5 w-5" /> Resume
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setFinish(true)}>
              <CheckCircle2 className="h-5 w-5" /> Finish and save
            </Button>
            <Button variant="danger" size="lg" onClick={() => setDiscard(true)}>
              <XCircle className="h-5 w-5" /> Discard
            </Button>
          </div>
        </Card>
      </motion.div>
      <Confirm
        open={discard}
        onOpenChange={setDiscard}
        danger
        title="Discard this workout?"
        body="It ends now and is kept in history as abandoned, with the sets you completed. It will not drive progression."
        confirmLabel="Discard"
        onConfirm={async () => {
          await abandonWorkout(session.id);
          toast.info("Workout discarded", { body: "Kept in history as abandoned." });
          router.push("/training");
        }}
      />
      <Confirm
        open={finish}
        onOpenChange={setFinish}
        title="Finish and save?"
        body="The workout is saved as completed with the sets you logged, and recommendations are generated."
        confirmLabel="Finish"
        onConfirm={onFinish}
      />
    </div>
  );
}

function SafetyStopped() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col justify-center">
      <Card className="text-center">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-bad/15 text-bad">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold">Session stopped for safety</h1>
        <p className="mt-1 text-sm text-muted">Logged as stopped. It does not count as a failed attempt and will not change your weights.</p>
        <SafetyCareNote className="mt-4 text-left" />
        <Link href="/training" className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-elevated font-semibold text-ink">Back to training</Link>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ logger

function Logger({ session, onFinish, onSafetyStop }: { session: WorkoutSession; onFinish: () => Promise<void>; onSafetyStop: () => void }) {
  const router = useRouter();
  const settings = useSettings();
  const unit = useUnit();
  const exMap = useExerciseMap();
  const now = useNow(1000);
  const wes = useLiveQuery(
    async () => (await getDb().sessionExercises.where("sessionId").equals(session.id).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.order - b.order),
    [session.id],
  );
  const sets = useLiveQuery(
    async () => (await getDb().sets.where("sessionId").equals(session.id).toArray()).filter((s) => !s.deletedAt).sort((a, b) => a.order - b.order),
    [session.id],
  );
  const [picker, setPicker] = React.useState(false);
  const [notes, setNotes] = React.useState(false);
  const [stop, setStop] = React.useState(false);
  const [finishAsk, setFinishAsk] = React.useState(false);
  const [endAsk, setEndAsk] = React.useState(false);
  const [deleteAsk, setDeleteAsk] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  // Bring the current exercise into view once, when the logger opens.
  const scrolled = React.useRef(false);
  React.useEffect(() => {
    if (scrolled.current || !wes?.length || !session.currentExerciseId) return;
    scrolled.current = true;
    const el = document.getElementById(`we-${session.currentExerciseId}`);
    if (el && wes[0].id !== session.currentExerciseId) el.scrollIntoView({ block: "start" });
  }, [wes, session.currentExerciseId]);

  const bySet = React.useMemo(() => {
    const m = new Map<string, typeof sets>();
    for (const s of sets ?? []) m.set(s.workoutExerciseId, [...(m.get(s.workoutExerciseId) ?? []), s]);
    return m;
  }, [sets]);

  const done = (sets ?? []).filter((s) => s.completedAt && s.kind !== "warmup").length;
  const total = (sets ?? []).filter((s) => s.kind !== "warmup").length;
  const open = (sets ?? []).filter((s) => !s.completedAt && s.kind !== "warmup").length;
  const volume = volumeOf(sets ?? [], (s) => exerciseLoadType(exMap.get(s.exerciseId), s.exerciseId));
  const paused = session.status === "paused";

  const finish = async () => {
    setBusy(true);
    await onFinish();
  };

  return (
    <div className="mx-auto max-w-2xl pb-32">
      {/* Sticky header */}
      <div className="sticky top-0 z-30 -mx-4 border-b border-line/50 bg-bg/90 px-4 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div className="flex items-center gap-1">
          <Link href="/training" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Leave the logger (the workout keeps running)">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            {session.programId === null ? (
              <DraftLine
                value={session.name}
                saveKey={`session-name:${session.id}`}
                onCommit={(v) => repo.update("sessions", session.id, { name: v.trim() || "Custom workout" })}
                className="-ml-1 h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1 text-sm font-bold text-ink outline-none hover:border-line focus:border-peach/70"
                aria-label="Workout name"
                placeholder="Custom workout"
              />
            ) : (
              <div className="truncate text-sm font-bold text-ink">{session.name}</div>
            )}
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              {session.programWeek ? <span>Week {session.programWeek}</span> : <span>Custom</span>}
              {session.isCalibration && <Badge tone="info">Calibration</Badge>}
              {session.isDeload && <Badge tone="warn">Deload</Badge>}
            </div>
          </div>
          <button
            onClick={() => setStop(true)}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-bad/40 bg-bad/10 px-3 text-sm font-semibold text-bad active:scale-95"
            aria-label="Stop for safety"
          >
            <ShieldAlert className="h-4 w-4" /> Stop
          </button>
          <Menu
            trigger={
              <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Workout options">
                <MoreHorizontal className="h-5 w-5" />
              </button>
            }
            items={[
              { label: "Workout notes", icon: <NotebookPen className="h-4 w-4" />, onSelect: () => setNotes(true) },
              { label: "Add exercise", icon: <Plus className="h-4 w-4" />, onSelect: () => setPicker(true) },
              "separator",
              { label: "End without finishing", icon: <XCircle className="h-4 w-4" />, onSelect: () => setEndAsk(true) },
              { label: "Delete workout", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setDeleteAsk(true) },
            ]}
          />
        </div>

        <div className="mt-2 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className={cn("tnum text-3xl font-bold leading-none tracking-tight", paused ? "text-warn" : "text-ink")} aria-label="Active time">
              {formatDuration(activeElapsed(session, now))}
            </div>
            <div className="tnum mt-1 text-xs text-muted">
              {fmtVolume(volume, unit)} {unit} · {done}/{total} sets{paused ? " · paused" : ""}
            </div>
          </div>
          <button
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-line bg-elevated text-ink transition-transform active:scale-95"
            onClick={() => void repo.update("sessions", session.id, paused ? resume(session, Date.now()) : pause(session, Date.now()))}
            aria-label={paused ? "Resume workout" : "Pause workout"}
          >
            {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>
          <Button size="lg" onClick={() => (open > 0 ? setFinishAsk(true) : void finish())} disabled={busy}>
            <CheckCircle2 className="h-5 w-5" /> Finish
          </Button>
        </div>
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-line/50" aria-hidden>
          <motion.div className="h-full rounded-full bg-peach" animate={{ width: `${total ? (done / total) * 100 : 0}%` }} transition={{ type: "spring", stiffness: 140, damping: 24 }} />
        </div>
      </div>

      {paused && (
        <motion.button
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={() => void repo.update("sessions", session.id, resume(session, Date.now()))}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-warn/40 bg-warn/10 py-3 text-sm font-semibold text-warn"
        >
          <Play className="h-4 w-4" /> Paused. Tap to resume
        </motion.button>
      )}

      <div className="mt-4 space-y-3">
        {wes === undefined || sets === undefined ? (
          <Skeleton className="h-64" />
        ) : wes.length === 0 ? (
          <EmptyState icon={<Dumbbell className="h-8 w-8" />} title="No exercises yet" body="Add the first exercise to start logging." action={<Button onClick={() => setPicker(true)}><Plus className="h-4 w-4" /> Add exercise</Button>} />
        ) : (
          wes.map((we, i) => (
            <ExerciseCard
              key={we.id}
              we={we}
              sets={bySet.get(we.id) ?? []}
              session={session}
              index={i}
              count={wes.length}
              isCurrent={session.currentExerciseId === we.id}
              exMap={exMap}
              unit={unit}
              settings={settings}
            />
          ))
        )}
      </div>

      {wes && wes.length > 0 && (
        <div className="mt-4 grid gap-2">
          <Button variant="outline" size="lg" onClick={() => setPicker(true)}>
            <Plus className="h-5 w-5" /> Add exercise
          </Button>
          <Button size="xl" onClick={() => (open > 0 ? setFinishAsk(true) : void finish())} disabled={busy}>
            <CheckCircle2 className="h-5 w-5" /> Finish workout
          </Button>
        </div>
      )}

      <RestTimerDock session={session} />

      <ExercisePicker open={picker} onOpenChange={setPicker} title="Add exercise" onPick={(id) => { setPicker(false); void addExerciseToSession(session.id, id); }} />

      <Sheet open={notes} onOpenChange={setNotes} title="Workout notes">
        <DraftText
          value={session.notes}
          saveKey={`session-notes:${session.id}`}
          onCommit={(v) => repo.update("sessions", session.id, { notes: v })}
          placeholder="How did it go? Energy, pain, gym was busy…"
          className="min-h-36"
          aria-label="Workout notes"
          autoFocus
        />
      </Sheet>

      <StopForSafetySheet
        open={stop}
        onOpenChange={setStop}
        onStop={async () => {
          await flushAll();
          await abandonWorkout(session.id, { safety: true });
          setStop(false);
          onSafetyStop();
        }}
      />
      <Confirm
        open={finishAsk}
        onOpenChange={setFinishAsk}
        title="Finish workout?"
        body={`${open} set${open === 1 ? " is" : "s are"} not completed. They stay in the log as not done and do not count.`}
        confirmLabel="Finish"
        onConfirm={finish}
      />
      <Confirm
        open={endAsk}
        onOpenChange={setEndAsk}
        title="End without finishing?"
        body="The workout is kept in history as abandoned with the sets you completed. It does not drive progression."
        confirmLabel="End workout"
        danger
        onConfirm={async () => {
          await flushAll();
          await abandonWorkout(session.id);
          toast.info("Workout ended", { body: "Kept in history as abandoned." });
          router.push("/training");
        }}
      />
      <Confirm
        open={deleteAsk}
        onOpenChange={setDeleteAsk}
        title="Delete this workout?"
        body="Removes the workout and every set from history. You can undo for a few seconds."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await flushAll();
          const ids = await deleteWorkout(session.id);
          toast.info("Workout deleted", { action: { label: "Undo", onClick: () => void restoreWorkout(session.id, ids) } });
          router.push("/training");
        }}
      />
    </div>
  );
}
