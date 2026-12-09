"use client";
import { toast } from "@/components/ui";
import { repo } from "@/lib/repo";

/** Thin aliases over lib/repo (the only write path) for this module's tables. */
export type ProgressTable = "bodyweights" | "measurements" | "photos" | "cardio" | "checkins";

export const createRec = repo.create;
export const updateRec = repo.update;

/** Soft delete with an Undo toast. */
export async function softDelete(name: ProgressTable, id: string, label: string) {
  await repo.remove(name, id);
  toast.info(`${label} deleted`, { action: { label: "Undo", onClick: () => { void repo.restore(name, id); } } });
}
