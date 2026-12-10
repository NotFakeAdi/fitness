import type { DateKey, ImportSource } from "../types";

/** What an import will do (before) or did (after). Counts exclude duplicates. */
export interface ImportPreview {
  source: ImportSource;
  workouts: number;
  /** Existing Dusk sessions that gained data (e.g. heart rate added to a logged workout). */
  merged: number;
  sets: number;
  /** Names of exercises that will be created because nothing in the library matched. */
  newExercises: string[];
  cardio: number;
  bodyweights: number;
  /** Items skipped because they were already imported. */
  duplicates: number;
  dateRange: { from: DateKey; to: DateKey } | null;
  warnings: string[];
}

/** Parsed and matched, nothing written yet. Call apply() to write. Re-running apply is safe (dedupe). */
export interface ImportPlan {
  preview: ImportPreview;
  apply: (onProgress?: (fraction: number) => void) => Promise<ImportPreview>;
}
