"use client";
import * as React from "react";
import { Plus, SearchX } from "lucide-react";
import { Button, Sheet, Skeleton } from "@/components/ui";
import type { Exercise } from "@/lib/types";
import { DEFAULT_FILTERS, filterExercises, type MuscleGroup } from "@/lib/exercises/catalog";
import { useExercises, useProgrammeIds, useRecentExerciseIds } from "@/lib/exercises/hooks";
import { ExerciseRow } from "./exercise-card";
import { ExerciseFormSheet } from "./exercise-form";
import { GroupChips, SearchField, useDebounced } from "./exercise-library";

export interface ExercisePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (exerciseId: string) => void;
  title?: string;
}

function Section({ title, items, onPick, programmeIds }: { title: string; items: Exercise[]; onPick: (id: string) => void; programmeIds: Set<string> }) {
  if (items.length === 0) return null;
  return (
    <section className="mb-3">
      <h3 className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{title}</h3>
      <ul>
        {items.map((ex) => (
          <li key={ex.id}><ExerciseRow exercise={ex} onPick={onPick} inProgramme={programmeIds.has(ex.id)} /></li>
        ))}
      </ul>
    </section>
  );
}

/** Bottom sheet for choosing an exercise: search, quick muscle chips, recent and programme exercises first. */
export function ExercisePicker({ open, onOpenChange, onPick, title = "Choose an exercise" }: ExercisePickerProps) {
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState<MuscleGroup | "all">("all");
  const [creating, setCreating] = React.useState(false);
  const debounced = useDebounced(query, 120);

  // Fresh state every time the picker opens.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setQuery(""); setGroup("all"); }
  }

  const pick = (id: string) => { onPick(id); onOpenChange(false); };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        wide
        footer={
          <Button variant="secondary" onClick={() => setCreating(true)} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" /> Create custom exercise
          </Button>
        }
      >
        <div className="sticky top-0 z-20 -mx-5 space-y-2.5 bg-surface px-5 pb-3 pt-1">
          <SearchField value={query} onChange={setQuery} placeholder="Search exercises" />
          <GroupChips value={group} onChange={setGroup} className="-mx-5 px-5 sm:mx-0 sm:px-0" />
        </div>
        <PickerList query={debounced} group={group} onPick={pick} onCreate={() => setCreating(true)} />
      </Sheet>
      <ExerciseFormSheet
        open={creating}
        onOpenChange={setCreating}
        initialName={query.trim()}
        onSaved={(ex) => pick(ex.id)}
      />
    </>
  );
}

function PickerList({ query, group, onPick, onCreate }: { query: string; group: MuscleGroup | "all"; onPick: (id: string) => void; onCreate: () => void }) {
  const exercises = useExercises();
  const programmeIds = useProgrammeIds();
  const recentIds = useRecentExerciseIds(8);

  if (!exercises) {
    return <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>;
  }
  const pids = programmeIds ?? new Set<string>();
  const results = filterExercises(exercises, { ...DEFAULT_FILTERS, query, group }, pids);

  if (results.length === 0) {
    return (
      <div className="flex flex-col items-center px-4 py-10 text-center">
        <SearchX className="mb-3 h-8 w-8 text-muted" />
        <p className="font-semibold text-ink">No exercises match{query ? ` “${query}”` : ""}</p>
        <p className="mt-1 text-sm text-muted">Add it to your library and it is picked straight away.</p>
        <Button className="mt-4" onClick={onCreate}><Plus className="h-4 w-4" /> Create {query ? `“${query}”` : "custom exercise"}</Button>
      </div>
    );
  }

  if (query.trim()) {
    return <Section title={`${results.length} ${results.length === 1 ? "result" : "results"}`} items={results} onPick={onPick} programmeIds={pids} />;
  }

  const byId = new Map(results.map((e) => [e.id, e]));
  const recent = (recentIds ?? []).map((id) => byId.get(id)).filter((e): e is Exercise => !!e);
  const shown = new Set(recent.map((e) => e.id));
  const programme = results.filter((e) => pids.has(e.id) && !shown.has(e.id));
  programme.forEach((e) => shown.add(e.id));
  const rest = results.filter((e) => !shown.has(e.id));

  return (
    <>
      <Section title="Recent" items={recent} onPick={onPick} programmeIds={pids} />
      <Section title="In your programme" items={programme} onPick={onPick} programmeIds={pids} />
      <Section title={recent.length || programme.length ? "All exercises" : `${rest.length} exercises`} items={rest} onPick={onPick} programmeIds={pids} />
    </>
  );
}
