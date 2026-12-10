"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { getDb } from "@/lib/db";
import { useSettings } from "@/lib/settings";
import type { WorkoutSession } from "@/lib/types";
import { exerciseLoadType, finishWorkout, type FinishResult } from "@/lib/training/ops";
import { volumeOf } from "@/lib/training/stats";
import { workoutPrefs } from "@/lib/training/prefs";
import { FinishSummary } from "./finish-summary";
import { useExerciseMap, useLiveSession, useNow, useSessionLifecycle, useUnit, useWakeLock } from "./hooks";
import { flushAll } from "./persist";
import { RestTimerDock } from "./rest-timer";
import { WorkoutExerciseList } from "./workout-exercise-list";
import { PausedBanner, WorkoutHeader } from "./workout-header";
import { useWorkoutModals, WorkoutModals } from "./workout-modals";
import { StartPanel } from "./workout-start";
import { LoggerSkeleton, RecoveryScreen, SafetyStopped } from "./workout-states";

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

// ------------------------------------------------------------------ logger

function Logger({ session, onFinish, onSafetyStop }: { session: WorkoutSession; onFinish: () => Promise<void>; onSafetyStop: () => void }) {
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
  const m = useWorkoutModals();
  const [busy, setBusy] = React.useState(false);
  // Keep the screen on while the workout is live. The Logger unmounts on finish / discard,
  // which releases the lock; paused sessions keep it so the phone doesn't lock mid-break.
  useWakeLock(workoutPrefs(settings).wakeLock && (session.status === "in_progress" || session.status === "paused"));

  // Bring the current exercise into view once, when the logger opens.
  const scrolled = React.useRef(false);
  React.useEffect(() => {
    if (scrolled.current || !wes?.length || !session.currentExerciseId) return;
    scrolled.current = true;
    const el = document.getElementById(`we-${session.currentExerciseId}`);
    if (el && wes[0].id !== session.currentExerciseId) el.scrollIntoView({ block: "start" });
  }, [wes, session.currentExerciseId]);

  const bySet = React.useMemo(() => {
    const map = new Map<string, typeof sets>();
    for (const s of sets ?? []) map.set(s.workoutExerciseId, [...(map.get(s.workoutExerciseId) ?? []), s]);
    return map;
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
  const requestFinish = () => (open > 0 ? m.setFinishAsk(true) : void finish());

  return (
    <div className="mx-auto max-w-2xl pb-32">
      <WorkoutHeader
        session={session}
        now={now}
        unit={unit}
        volume={volume}
        done={done}
        total={total}
        busy={busy}
        onStop={() => m.setStop(true)}
        onNotes={() => m.setNotes(true)}
        onAddExercise={() => m.setPicker(true)}
        onEnd={() => m.setEndAsk(true)}
        onDelete={() => m.setDeleteAsk(true)}
        onFinish={requestFinish}
      />

      {paused && <PausedBanner session={session} />}

      <WorkoutExerciseList session={session} wes={wes} sets={sets} bySet={bySet} exMap={exMap} unit={unit} settings={settings} onAddExercise={() => m.setPicker(true)} />

      {wes && wes.length > 0 && (
        <div className="mt-4 grid gap-2">
          <Button variant="outline" size="lg" onClick={() => m.setPicker(true)}>
            <Plus className="h-5 w-5" /> Add exercise
          </Button>
          <Button size="xl" onClick={requestFinish} disabled={busy}>
            <CheckCircle2 className="h-5 w-5" /> Finish workout
          </Button>
        </div>
      )}

      <RestTimerDock session={session} />

      <WorkoutModals m={m} session={session} openSets={open} onFinish={finish} onSafetyStop={onSafetyStop} />
    </div>
  );
}
