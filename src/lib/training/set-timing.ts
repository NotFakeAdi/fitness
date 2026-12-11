import type { WorkoutSet } from "../types";

/** Only real completion timestamps should be passed here. Imports may synthesize them. */
export function loggedSetGaps(sets: readonly Pick<WorkoutSet, "id" | "completedAt">[]): Map<string, number> {
  const ordered = sets.flatMap((set) => {
    const at = set.completedAt ? Date.parse(set.completedAt) : NaN;
    return Number.isFinite(at) ? [{ id: set.id, at }] : [];
  }).sort((a, b) => a.at - b.at);

  const gaps = new Map<string, number>();
  for (let i = 1; i < ordered.length; i++) {
    const gap = ordered[i].at - ordered[i - 1].at;
    if (gap > 0) gaps.set(ordered[i].id, gap);
  }
  return gaps;
}

export function secondsPerRep(durationSec: number | undefined, reps: number | null): number | null {
  return durationSec != null && Number.isFinite(durationSec) && durationSec > 0 && reps != null && reps > 0
    ? durationSec / reps
    : null;
}
