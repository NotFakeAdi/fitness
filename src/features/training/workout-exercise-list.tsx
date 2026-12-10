"use client";
/** The logger's exercise cards (or a loading / empty state). */
import { Dumbbell, Plus } from "lucide-react";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import type { Exercise, Settings, WeightUnit, WorkoutExercise, WorkoutSession, WorkoutSet } from "@/lib/types";
import { ExerciseCard } from "./exercise-card";

export function WorkoutExerciseList({
  session, wes, sets, bySet, exMap, unit, settings, onAddExercise,
}: {
  session: WorkoutSession;
  wes: WorkoutExercise[] | undefined;
  sets: WorkoutSet[] | undefined;
  bySet: Map<string, WorkoutSet[] | undefined>;
  exMap: Map<string, Exercise>;
  unit: WeightUnit;
  settings: Settings | undefined;
  onAddExercise: () => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      {wes === undefined || sets === undefined ? (
        <Skeleton className="h-64" />
      ) : wes.length === 0 ? (
        <EmptyState icon={<Dumbbell className="h-8 w-8" />} title="No exercises yet" body="Add the first exercise to start logging." action={<Button onClick={onAddExercise}><Plus className="h-4 w-4" /> Add exercise</Button>} />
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
  );
}
