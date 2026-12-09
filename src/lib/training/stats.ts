import { e1rm, round } from "@/lib/units";
import type { LoadType, WorkoutSet } from "@/lib/types";

type SetLike = Pick<WorkoutSet, "kind" | "weight" | "reps" | "completedAt">;

export const isDone = (s: Pick<WorkoutSet, "completedAt">) => !!s.completedAt;
export const countsForWork = (s: SetLike) => isDone(s) && s.kind !== "warmup";

/**
 * Volume load (kg Ã— reps) of completed working sets. Warm-ups are excluded.
 * Assisted exercises are excluded (assistance is not lifted load).
 * Smith "plates" volume uses the logged plate weight (the bar weight is unknown).
 */
export function volumeOf<T extends SetLike>(sets: T[], loadTypeOf: (s: T) => LoadType | undefined = () => "weight"): number {
  let v = 0;
  for (const s of sets) {
    if (!countsForWork(s) || s.weight === null || s.reps === null) continue;
    if (loadTypeOf(s) === "assisted") continue;
    v += s.weight * s.reps;
  }
  return round(v, 1);
}

export type PrKind = "weight" | "e1rm" | "reps";

export interface PrHit {
  kind: PrKind;
  label: string;
  value: number;
  previous: number;
}

/**
 * PR detection for one just-completed set against earlier completed sets of the same exercise.
 * Only reported when there IS earlier history (a first-ever set is not a "PR").
 * Assisted exercises: weight / e1RM PRs do not apply (less is harder); reps-at-weight still does.
 */
export function detectPrs(
  set: Pick<WorkoutSet, "kind" | "weight" | "reps">,
  previous: Pick<WorkoutSet, "kind" | "weight" | "reps">[],
  loadType: LoadType = "weight",
): PrHit[] {
  if (set.kind === "warmup" || set.reps === null || set.reps < 1) return [];
  const prior = previous.filter((p) => p.kind !== "warmup" && p.reps !== null && p.reps > 0);
  if (prior.length === 0) return [];
  const hits: PrHit[] = [];
  const w = set.weight;
  const loadMatters = loadType === "weight" || loadType === "plates";

  if (loadMatters && w !== null && w > 0) {
    const priorWeights = prior.map((p) => p.weight ?? 0);
    const maxW = Math.max(...priorWeights);
    if (w > maxW + 1e-9) hits.push({ kind: "weight", label: "Heaviest weight", value: w, previous: maxW });

    const est = e1rm(w, set.reps);
    if (est !== null) {
      const priorE = prior.map((p) => (p.weight ? e1rm(p.weight, p.reps!) : null)).filter((x): x is number => x !== null);
      const maxE = priorE.length ? Math.max(...priorE) : 0;
      if (priorE.length && est > maxE + 1e-9) hits.push({ kind: "e1rm", label: "Best estimated 1RM", value: round(est, 1), previous: round(maxE, 1) });
    }
  }
  const sameW = prior.filter((p) => (p.weight ?? null) === (w ?? null));
  if (sameW.length) {
    const maxR = Math.max(...sameW.map((p) => p.reps!));
    if (set.reps > maxR) hits.push({ kind: "reps", label: "Most reps at this weight", value: set.reps, previous: maxR });
  }
  return hits;
}
