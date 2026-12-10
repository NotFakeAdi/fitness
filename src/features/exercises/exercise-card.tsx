"use client";
import * as React from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Badge, Menu } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Exercise } from "@/lib/types";
import { cap, equipmentLabel } from "@/lib/exercises/catalog";
import { ExerciseThumb } from "./exercise-media";

export const musclesLine = (ex: Exercise) => ex.primaryMuscles.map(cap).join(", ");

/** Library result: a list row on mobile, an image card from sm up. */
export function ExerciseCard({ exercise, inProgramme, onEdit, onDelete }: {
  exercise: Exercise; inProgramme: boolean; onEdit?: () => void; onDelete?: () => void;
}) {
  const ex = exercise;
  return (
    <div className="group relative min-w-0">
      <Link
        href={`/training/exercises/${encodeURIComponent(ex.id)}`}
        className={cn(
          "flex min-w-0 items-center gap-3 rounded-2xl border border-line/70 bg-surface/90 p-2.5 pr-3 shadow-[var(--shadow-card)] transition-all duration-200",
          "hover:border-muted/50 hover:bg-elevated/80 sm:h-full sm:flex-col sm:items-stretch sm:gap-0 sm:p-0 sm:hover:-translate-y-0.5",
        )}
      >
        <div className="h-14 w-14 shrink-0 sm:aspect-[4/3] sm:h-auto sm:w-full">
          <ExerciseThumb exerciseId={ex.id} exercise={ex} fill className="sm:rounded-b-none sm:rounded-t-2xl sm:border-x-0 sm:border-t-0" />
        </div>
        <div className="min-w-0 flex-1 sm:p-3.5">
          <p className={cn("truncate font-semibold text-ink sm:whitespace-normal sm:leading-snug", (onEdit || onDelete) && "pr-8 sm:pr-0")}>{ex.name}</p>
          <p className="mt-0.5 truncate text-xs text-muted">
            {musclesLine(ex)} <span className="text-muted/50">·</span> {equipmentLabel(ex.equipment)}
          </p>
          {(inProgramme || ex.isCustom) && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {inProgramme && <Badge tone="accent">In programme</Badge>}
              {ex.isCustom && <Badge tone="info">Custom</Badge>}
            </div>
          )}
        </div>
      </Link>
      {(onEdit || onDelete) && (
        <div className="absolute right-2 top-2">
          <Menu
            trigger={
              <button
                aria-label={`Options for ${ex.name}`}
                className="grid h-8 w-8 place-items-center rounded-lg bg-bg/70 text-muted backdrop-blur transition-colors hover:bg-elevated hover:text-ink"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            }
            items={[
              ...(onEdit ? [{ label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: onEdit }] : []),
              ...(onDelete ? [{ label: "Delete", icon: <Trash2 className="h-4 w-4" />, onSelect: onDelete, danger: true }] : []),
            ]}
          />
        </div>
      )}
    </div>
  );
}

/** Compact tappable row for the picker. */
export function ExerciseRow({ exercise, onPick, inProgramme }: { exercise: Exercise; onPick: (id: string) => void; inProgramme?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onPick(exercise.id)}
      className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/5 focus-visible:bg-white/5 active:bg-white/8"
    >
      <ExerciseThumb exerciseId={exercise.id} exercise={exercise} size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{exercise.name}</span>
        <span className="block truncate text-xs text-muted">
          {musclesLine(exercise)} · {equipmentLabel(exercise.equipment)}
        </span>
      </span>
      {inProgramme && <Badge tone="accent" className="hidden min-[400px]:inline-flex">Programme</Badge>}
      {exercise.isCustom && <Badge tone="info">Custom</Badge>}
    </button>
  );
}
