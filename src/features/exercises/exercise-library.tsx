"use client";
import * as React from "react";
import { Dumbbell, Plus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Button, Collapse, Confirm, EmptyState, NativeSelect, PageHeader, Segmented, Skeleton, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Equipment, Exercise, MovementPattern } from "@/lib/types";
import {
  DEFAULT_FILTERS, EQUIPMENT, MUSCLE_GROUPS, PATTERNS, activeFilterCount, filterExercises,
  type ExerciseFilters, type MuscleGroup,
} from "@/lib/exercises/catalog";
import { deleteCustomExercise, restoreExercise, useExercises, useProgrammeIds } from "@/lib/exercises/hooks";
import { ExerciseCard } from "./exercise-card";
import { ExerciseFormSheet } from "./exercise-form";

export function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SearchField({ value, onChange, placeholder = "Search exercises", autoFocus, inputRef }: {
  value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-xl border border-line bg-bg/60 pl-9 pr-10 text-ink outline-none transition-colors placeholder:text-muted/60 focus:border-peach/70 focus:bg-bg [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-0.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function GroupChips({ value, onChange, className }: { value: MuscleGroup | "all"; onChange: (v: MuscleGroup | "all") => void; className?: string }) {
  const opts: { value: MuscleGroup | "all"; label: string }[] = [{ value: "all", label: "All" }, ...MUSCLE_GROUPS];
  return (
    <div className={cn("-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0", className)} role="group" aria-label="Muscle group">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-10 shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
            value === o.value ? "border-peach bg-peach text-bg" : "border-line bg-bg/40 text-muted hover:border-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ExerciseLibrary() {
  const exercises = useExercises();
  const programmeIds = useProgrammeIds();
  const [filters, setFilters] = React.useState<ExerciseFilters>(DEFAULT_FILTERS);
  const [query, setQuery] = React.useState("");
  const debounced = useDebounced(query);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Exercise | null>(null);
  const [deleting, setDeleting] = React.useState<Exercise | null>(null);

  const f = { ...filters, query: debounced };
  const set = <K extends keyof ExerciseFilters>(k: K, v: ExerciseFilters[K]) => setFilters((p) => ({ ...p, [k]: v }));
  const pids = programmeIds ?? new Set<string>();
  const results = exercises ? filterExercises(exercises, f, pids) : [];
  const nActive = activeFilterCount(filters);
  const hasCustom = !!exercises?.some((e) => e.isCustom);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  // Filters behind the toggle (the muscle-group chips stay visible).
  const extraFilters = [
    filters.equipment !== "all", filters.pattern !== "all", filters.category !== "all", filters.inProgramme, !!filters.customOnly,
  ].filter(Boolean).length;

  const reset = () => { setFilters(DEFAULT_FILTERS); setQuery(""); };

  async function confirmDelete() {
    if (!deleting) return;
    const ex = deleting;
    await deleteCustomExercise(ex.id);
    toast.info("Exercise deleted", { body: ex.name, action: { label: "Undo", onClick: () => void restoreExercise(ex.id) } });
  }

  return (
    <div className="min-w-0">
      <PageHeader
        title="Exercises"
        actions={
          <Button variant="secondary" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus className="h-4 w-4" /> New
          </Button>
        }
      />

      <div className="space-y-3">
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SearchField value={query} onChange={setQuery} placeholder="Search exercises" />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            aria-label={`Filters${extraFilters ? ` (${extraFilters} on)` : ""}`}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors",
              filtersOpen || extraFilters ? "border-peach/60 bg-peach/10 text-ink" : "border-line bg-bg/40 text-muted hover:text-ink",
            )}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Filters</span>
            {extraFilters > 0 && <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-peach px-1 text-[11px] font-bold text-bg">{extraFilters}</span>}
          </button>
        </div>
        <GroupChips value={filters.group} onChange={(v) => set("group", v)} />
        <Collapse open={filtersOpen}>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <label className="min-w-0 sm:w-44">
            <span className="sr-only">Equipment</span>
            <NativeSelect value={filters.equipment} onChange={(e) => set("equipment", e.target.value as Equipment | "all")} className="h-10 text-sm">
              <option value="all">All equipment</option>
              {EQUIPMENT.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </label>
          <label className="min-w-0 sm:w-48">
            <span className="sr-only">Movement pattern</span>
            <NativeSelect value={filters.pattern} onChange={(e) => set("pattern", e.target.value as MovementPattern | "all")} className="h-10 text-sm">
              <option value="all">All patterns</option>
              {PATTERNS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </label>
          <Segmented
            size="sm"
            className="col-span-2 sm:col-span-1"
            value={filters.category}
            onChange={(v) => set("category", v)}
            options={[{ value: "all", label: "All types" }, { value: "compound", label: "Compound" }, { value: "isolation", label: "Isolation" }]}
          />
          <label className="col-span-2 flex h-10 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-bg/40 px-3 text-sm font-medium text-ink sm:col-span-1">
            In my programme
            <Switch checked={filters.inProgramme} onCheckedChange={(v) => set("inProgramme", v)} label="Only exercises in my programme" />
          </label>
          {hasCustom && (
            <label className="col-span-2 flex h-10 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-bg/40 px-3 text-sm font-medium text-ink sm:col-span-1">
              Custom only
              <Switch checked={!!filters.customOnly} onCheckedChange={(v) => set("customOnly", v)} label="Only my custom exercises" />
            </label>
          )}
        </div>
        </Collapse>
        <div className="flex min-h-8 items-center justify-between gap-2 text-sm">
          <p className="text-muted" aria-live="polite">
            {exercises ? (
              <><span className="tnum font-semibold text-ink">{results.length}</span> {results.length === 1 ? "exercise" : "exercises"}{debounced.trim() && <> for “{debounced.trim()}”</>}</>
            ) : " "}
          </p>
          {(nActive > 0 || query) && (
            <Button size="sm" variant="ghost" onClick={reset}>Reset</Button>
          )}
        </div>
      </div>

      <div className="mt-3">
        {!exercises ? (
          <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[76px] sm:h-60" />)}
          </div>
        ) : exercises.length === 0 ? (
          <EmptyState icon={<Dumbbell className="h-8 w-8" />} title="Library is empty" />
        ) : results.length === 0 ? (
          <EmptyState
            icon={<SearchX className="h-8 w-8" />}
            title="No matches"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={reset}>Reset filters</Button>
                <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-4 w-4" /> Create custom</Button>
              </div>
            }
          />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 2xl:grid-cols-4">
            {results.map((ex) => (
              <li key={ex.id} className="min-w-0">
                <ExerciseCard
                  exercise={ex}
                  inProgramme={pids.has(ex.id)}
                  onEdit={ex.isCustom ? () => { setEditing(ex); setFormOpen(true); } : undefined}
                  onDelete={ex.isCustom ? () => setDeleting(ex) : undefined}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <ExerciseFormSheet
        open={formOpen}
        onOpenChange={(v) => { setFormOpen(v); if (!v) setEditing(null); }}
        exercise={editing}
        initialName={editing ? "" : query.trim()}
      />
      <Confirm
        open={!!deleting}
        onOpenChange={(v) => { if (!v) setDeleting(null); }}
        title={`Delete “${deleting?.name ?? ""}”?`}
        body="Logged sets keep their history."
        confirmLabel="Delete"
        danger
        onConfirm={confirmDelete}
      />
    </div>
  );
}
