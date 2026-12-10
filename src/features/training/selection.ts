"use client";
import * as React from "react";
import { toast } from "@/components/ui";
import { completeRestDay, deleteWorkout } from "@/lib/training/ops";
import type { Program, ProgramDay } from "@/lib/types";

/**
 * The rotation is a suggestion. The user can pick any programme day; the pick is shared by the
 * rotation strip and the Today card (module-level store, survives navigation in this tab).
 * null = follow the suggestion.
 */
let selected: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setSelectedDay(id: string | null) {
  selected = id;
  emit();
}

export function useSelectedDay(): [string | null, (id: string | null) => void] {
  const v = React.useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => selected,
    () => null,
  );
  return [v, setSelectedDay];
}

/** Log the active-rest day now (any time). The sequence moves on; Undo removes it. */
export async function logRestDay(program: Program, day: ProgramDay, today: string) {
  const s = await completeRestDay(program, day, today);
  setSelectedDay(null);
  toast.success("Rest day logged", {
    body: "The next suggestion follows from it.",
    action: { label: "Undo", onClick: () => void deleteWorkout(s.id) },
  });
  return s;
}
