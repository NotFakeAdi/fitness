"use client";
/** Sheets and confirmations opened from the live logger. */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Confirm, Sheet, toast } from "@/components/ui";
import { repo } from "@/lib/repo";
import type { WorkoutSession } from "@/lib/types";
import { abandonWorkout, addExerciseToSession, deleteWorkout, restoreWorkout } from "@/lib/training/ops";
import { ExercisePicker } from "@/features/exercises/exercise-picker";
import { DraftText } from "./draft-input";
import { flushAll } from "./persist";
import { StopForSafetySheet } from "./safety";

/** Open state of every logger modal. */
export function useWorkoutModals() {
  const [picker, setPicker] = React.useState(false);
  const [notes, setNotes] = React.useState(false);
  const [stop, setStop] = React.useState(false);
  const [finishAsk, setFinishAsk] = React.useState(false);
  const [endAsk, setEndAsk] = React.useState(false);
  const [deleteAsk, setDeleteAsk] = React.useState(false);
  return { picker, setPicker, notes, setNotes, stop, setStop, finishAsk, setFinishAsk, endAsk, setEndAsk, deleteAsk, setDeleteAsk };
}
export type WorkoutModalState = ReturnType<typeof useWorkoutModals>;

export function WorkoutModals({ m, session, openSets, onFinish, onSafetyStop }: {
  m: WorkoutModalState;
  session: WorkoutSession;
  /** Non-warm-up sets not completed yet. */
  openSets: number;
  onFinish: () => Promise<void>;
  onSafetyStop: () => void;
}) {
  const router = useRouter();
  return (
    <>
      <ExercisePicker open={m.picker} onOpenChange={m.setPicker} title="Add exercise" onPick={(id) => { m.setPicker(false); void addExerciseToSession(session.id, id); }} />

      <Sheet open={m.notes} onOpenChange={m.setNotes} title="Workout notes">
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
        open={m.stop}
        onOpenChange={m.setStop}
        onStop={async () => {
          await flushAll();
          await abandonWorkout(session.id, { safety: true });
          m.setStop(false);
          onSafetyStop();
        }}
      />
      <Confirm
        open={m.finishAsk}
        onOpenChange={m.setFinishAsk}
        title="Finish workout?"
        body={`${openSets} set${openSets === 1 ? " is" : "s are"} not completed. They stay in the log as not done and do not count.`}
        confirmLabel="Finish"
        onConfirm={onFinish}
      />
      <Confirm
        open={m.endAsk}
        onOpenChange={m.setEndAsk}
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
        open={m.deleteAsk}
        onOpenChange={m.setDeleteAsk}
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
    </>
  );
}
