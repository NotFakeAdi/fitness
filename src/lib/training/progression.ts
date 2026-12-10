import { round } from "@/lib/units";
import type { GymInventory, ID, ProgramExercise, Recommendation, SetKind } from "@/lib/types";
import { backoffLoad, dumbbellGap, nextLoad, prevLoad, reduceLoad, roundLoad, type LoadKind } from "./loads";

/**
 * Progression engine (pure).
 *
 * HOW PRESCRIPTIONS CHANGE — the one rule:
 *   The programme exercise's `startWeight` (and `backoffStartWeight`) IS the current working weight.
 *   The engine never writes it. After a workout it produces Recommendation rows (status "pending")
 *   with a plain-language reason. Only when the user taps Accept does `acceptRecommendation`
 *   (features/training/ops.ts) update `startWeight` on the programme via repo.update("programs")
 *   and append an entry to `program.changelog`. Dismissed recommendations change nothing.
 *   `prescribe()` therefore always reads targets straight from the programme, so what the user
 *   sees in the programme editor is exactly what the logger prescribes.
 *
 * "Hold / beat the reps" and "repeat once" verdicts are informational: they are shown on the
 *  post-workout summary but not stored (nothing to accept).
 */

export const CALIBRATE_TEXT = "Calibrate: ramp up, stop at the first set at the bottom of the range with ~3 RIR.";

/** One logged set as the engine sees it. */
export interface LoggedSet {
  kind: SetKind;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  completed: boolean;
}

/** One past session's performance of an exercise. Arrays of these are NEWEST FIRST. */
export interface ExercisePerformance {
  sessionId: ID;
  dateKey: string;
  isDeload: boolean;
  isCalibration: boolean;
  sets: LoggedSet[];
}

export interface EngineContext {
  loadKind: LoadKind;
  lowerBody: boolean;
  /** The user's gym (lib/gym.ts getGym). Omitted = the original owner's gym. */
  gym?: GymInventory;
}

export type DecisionKind = "increase" | "hold" | "reduce" | "info";

export interface Decision {
  kind: DecisionKind;
  fromWeight: number | null;
  toWeight: number | null;
  reason: string;
  /** Stored as a pending Recommendation (actionable) or only shown (hold / repeat). */
  persist: boolean;
}

export interface PlannedSet {
  kind: SetKind;
  targetWeight: number | null;
  repMin: number | null;
  repMax: number | null;
  targetRir: number | null;
}

export interface Prescription {
  sets: PlannedSet[];
  calibrate: boolean;
  /** Short explanation shown on the exercise card (calibration, deload). */
  note: string | null;
  /** RIR label, e.g. "2", "3", "3–4". */
  rirLabel: string;
}

export const RATE_CAP_KG = { lower: 10, upper: 5 } as const;
const RATE_WINDOW_DAYS = 28;

const fmt = (kg: number | null) => (kg === null ? "?" : `${round(kg, 2)} kg`);
const done = (s: LoggedSet) => s.completed && s.reps !== null && s.reps > 0;

// ------------------------------------------------------------------ prescription

export function prescribe(
  pe: ProgramExercise,
  opts: { loadKind: LoadKind; isCalibration: boolean; isDeload: boolean; lastTopLoad?: number | null; gym?: GymInventory },
): Prescription {
  const { loadKind, isCalibration, isDeload, gym } = opts;
  const noLoad = pe.progression === "none" || loadKind === "bodyweight";
  const calibrate = !noLoad && pe.startWeight === null;

  if (pe.role === "main" && pe.progression === "topset") {
    if (isDeload) {
      const base = opts.lastTopLoad ?? pe.startWeight;
      const top = base === null ? null : loadKind === "pin" ? round(Math.round(base * 0.9 * 2) / 2, 2) : roundLoad(loadKind, base * 0.9, "down", gym);
      const bo = top === null ? null : backoffLoad(loadKind, top, gym);
      return {
        calibrate: top === null && !noLoad,
        note: top === null ? CALIBRATE_TEXT : "Deload: top set ~90% of your last top set, bottom of the range, 3–4 RIR. One back-off.",
        rirLabel: "3–4",
        sets: [
          { kind: "top", targetWeight: top, repMin: pe.repMin, repMax: pe.repMin, targetRir: 3 },
          { kind: "backoff", targetWeight: bo, repMin: pe.backoffRepMin, repMax: pe.backoffRepMin, targetRir: 3 },
        ],
      };
    }
    const top = noLoad ? null : pe.startWeight;
    const bo = top === null ? null : pe.backoffStartWeight ?? backoffLoad(loadKind, top, gym);
    const rir = isCalibration ? 3 : pe.targetRir ?? 2;
    const boRir = isCalibration ? 3 : Math.max(2, pe.targetRir ?? 2);
    const nBo = isCalibration ? Math.min(1, pe.backoffSets ?? 0) : pe.backoffSets ?? 0;
    return {
      calibrate,
      note: calibrate ? CALIBRATE_TEXT : isCalibration ? "Calibration week: stop every set at ~3 RIR, one back-off only." : null,
      rirLabel: String(rir),
      sets: [
        { kind: "top", targetWeight: top, repMin: pe.repMin, repMax: pe.repMax, targetRir: rir },
        ...Array.from({ length: nBo }, (): PlannedSet => ({
          kind: "backoff", targetWeight: bo, repMin: pe.backoffRepMin ?? pe.repMin, repMax: pe.backoffRepMax ?? pe.repMax, targetRir: boRir,
        })),
      ],
    };
  }

  const n = isDeload ? Math.max(1, Math.ceil(pe.sets / 2)) : pe.sets;
  const rir = isCalibration || isDeload ? 3 : pe.targetRir;
  const w = noLoad ? null : pe.startWeight;
  return {
    calibrate,
    note: calibrate ? CALIBRATE_TEXT : isDeload ? "Deload: half the sets, 3 RIR." : isCalibration ? "Calibration week: stop every set at ~3 RIR." : null,
    rirLabel: rir === null ? "–" : String(rir),
    sets: Array.from({ length: n }, (): PlannedSet => ({ kind: "working", targetWeight: w, repMin: pe.repMin, repMax: pe.repMax, targetRir: rir })),
  };
}

/**
 * Short set summary for previews ("1 × 5–8 + 1 back-off", "2 × 10–15"). Follows the week's
 * calibration / deload rules so the preview matches what the workout actually prescribes.
 */
export function prescriptionSummary(pe: ProgramExercise, flags: { isCalibration: boolean; isDeload: boolean }): string {
  // Load kind only changes target weights, never how many sets there are.
  const sets = prescribe(pe, { loadKind: "barbell", ...flags }).sets;
  const range = (min: number | null, max: number | null) =>
    min === null && max === null ? "–" : min === null || max === null || min === max ? String(min ?? max) : `${min}–${max}`;
  const top = sets.find((s) => s.kind === "top");
  if (top) {
    const bo = sets.filter((s) => s.kind === "backoff").length;
    return `1 × ${range(top.repMin, top.repMax)} + ${bo} back-off`;
  }
  return `${sets.length} × ${range(pe.repMin, pe.repMax)}`;
}

// ------------------------------------------------------------------ evaluation

/** Top set of a performance (the first completed "top" set). */
export function topSetOf(p: ExercisePerformance): LoggedSet | null {
  return p.sets.find((s) => s.kind === "top" && done(s) && s.weight !== null) ?? null;
}

/** Most recent top-set load from a non-deload session (for deload prescriptions). */
export function lastTopLoad(history: ExercisePerformance[]): number | null {
  for (const p of history) {
    if (p.isDeload) continue;
    const t = topSetOf(p);
    if (t?.weight != null) return t.weight;
  }
  return null;
}

function rirMeets(rir: number | null, target: number | null): boolean {
  if (rir === null || target === null) return true; // not logged: judge on reps alone
  return rir >= target - 0.5; // integer logging vs 1.5 targets
}

/** Apply the 4-week rate cap to a main-lift increase. Returns the capped load or null if no room. */
function applyRateCap(ctx: EngineContext, history: ExercisePerformance[], from: number, to: number): { to: number; capped: boolean } | null {
  const cap = ctx.lowerBody ? RATE_CAP_KG.lower : RATE_CAP_KG.upper;
  const latest = history[0]?.dateKey;
  if (!latest) return { to, capped: false };
  const [y, m, d] = latest.split("-").map(Number);
  const startMs = Date.UTC(y, m - 1, d) - RATE_WINDOW_DAYS * 86_400_000;
  let floor = from;
  for (const p of history) {
    const [py, pm, pd] = p.dateKey.split("-").map(Number);
    if (Date.UTC(py, pm - 1, pd) < startMs) break;
    if (p.isDeload) continue;
    const t = topSetOf(p);
    if (t?.weight != null) floor = Math.min(floor, t.weight);
  }
  if (to - floor <= cap + 1e-9) return { to, capped: false };
  const allowed = roundLoad(ctx.loadKind, floor + cap, "down", ctx.gym);
  if (allowed <= from + 1e-9) return null;
  return { to: allowed, capped: true };
}

function evaluateTopSet(pe: ProgramExercise, ctx: EngineContext, history: ExercisePerformance[]): Decision | null {
  const last = history[0];
  const top = topSetOf(last);
  if (!top || top.weight === null || top.reps === null) return null;
  const w = top.weight, reps = top.reps;
  const repMin = pe.repMin ?? 1, repMax = pe.repMax ?? repMin;
  const from = pe.startWeight;
  const lift = `${fmt(w)} × ${reps}${top.rir !== null ? ` @ ${top.rir} RIR` : ""}`;

  if (pe.startWeight === null) {
    return { kind: "info", fromWeight: null, toWeight: w, persist: true, reason: `Calibrated: your top set was ${lift}. Use ${fmt(w)} as the working top-set weight.` };
  }

  const failed = (s: LoggedSet) => (s.reps ?? 0) < repMin || (ctx.loadKind === "barbell" && s.rir !== null && s.rir < 1);
  if (failed(top)) {
    let fails = 0;
    for (const p of history) {
      if (p.isDeload) continue;
      const t = topSetOf(p);
      if (!t || t.weight === null || Math.abs(t.weight - w) > 1e-9) break;
      if (failed(t)) fails += 1; else break;
    }
    const why = reps < repMin ? `${reps} reps is below the ${repMin}–${repMax} range` : `${top.rir} RIR is a grind on a barbell (stop with at least 1 RIR)`;
    if (fails >= 2) {
      const to = reduceLoad(ctx.loadKind, w, ctx.gym);
      return {
        kind: "reduce", fromWeight: from, toWeight: to, persist: true,
        reason: `Two attempts at ${fmt(w)} missed the range (${why}). Take the top set 5–10% lighter${to === null ? " (one pin lighter)" : ` to ${fmt(to)}`} and build back up.`,
      };
    }
    return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${lift}: ${why}. Repeat ${fmt(w)} once more before changing anything.` };
  }

  const gap = ctx.loadKind === "dumbbell" ? dumbbellGap(w, ctx.gym) : null;
  if (reps >= repMax && rirMeets(top.rir, 2)) {
    const next = nextLoad(ctx.loadKind, w, pe.increment, ctx.gym);
    if (next === null) {
      if (ctx.loadKind === "pin") {
        return { kind: "increase", fromWeight: from, toWeight: null, persist: true, reason: `${lift} reached the top of the ${repMin}–${repMax} range with 2+ RIR. Move up one pin next time.` };
      }
      return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${lift} topped the range, but there is no heavier load available. Add reps.` };
    }
    const capped = applyRateCap(ctx, history, w, next);
    if (!capped) {
      return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${lift} topped the range, but the rate cap (${ctx.lowerBody ? RATE_CAP_KG.lower : RATE_CAP_KG.upper} kg in 4 weeks) is reached. Hold and add quality reps.` };
    }
    const gapNote = gap !== null && gap > 2.5 ? ` The next dumbbell is ${fmt(next)} (no in-between size): expect fewer reps at first.` : "";
    return {
      kind: "increase", fromWeight: from, toWeight: capped.to, persist: true,
      reason: `${lift} reached the top of the ${repMin}–${repMax} range with 2+ RIR. Go to ${fmt(capped.to)} next time.${capped.capped ? " (Limited by the 4-week rate cap.)" : ""}${gapNote}`,
    };
  }
  if (reps >= repMax) {
    return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${lift} hit ${repMax} reps but with less than 2 RIR. Hold the weight until it moves with 2 in reserve.` };
  }
  return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${lift} is in the ${repMin}–${repMax} range. Same weight next time, beat the reps.` };
}

function evaluateAccessory(pe: ProgramExercise, ctx: EngineContext, history: ExercisePerformance[]): Decision | null {
  const last = history[0];
  const working = last.sets.filter((s) => s.kind === "working" && done(s));
  if (working.length === 0) return null;
  const assisted = pe.progression === "assisted";
  const w = working[0].weight;
  if (w === null && !assisted) return null;
  const repMin = pe.repMin ?? 1, repMax = pe.repMax ?? repMin;
  const from = pe.startWeight;
  const unit = assisted ? " assistance" : "";

  if (pe.startWeight === null && w !== null) {
    return { kind: "info", fromWeight: null, toWeight: w, persist: true, reason: `Calibrated: ${working.length} set${working.length > 1 ? "s" : ""} at ${fmt(w)}${unit} (${working.map((s) => s.reps).join(", ")} reps). Use ${fmt(w)}${unit} as the working weight.` };
  }

  const repsList = working.map((s) => s.reps).join(", ");

  // Below range on the first set two sessions running -> one step easier.
  const firstBelow = (p: ExercisePerformance) => {
    const s = p.sets.find((x) => x.kind === "working" && done(x));
    return s ? { below: (s.reps ?? 0) < repMin, weight: s.weight } : null;
  };
  const f0 = firstBelow(last);
  if (f0?.below) {
    const f1 = history[1] ? firstBelow(history[1]) : null;
    if (f1?.below && f1.weight === f0.weight && !history[1].isDeload) {
      if (assisted) {
        const to = w === null ? null : pe.increment ? round(w + pe.increment, 2) : null;
        return { kind: "reduce", fromWeight: from, toWeight: to, persist: true, reason: `Two sessions below ${repMin} reps at ${fmt(w)} assistance. Use one pin MORE assistance${to !== null ? ` (${fmt(to)})` : ""} and build back.` };
      }
      const to = w === null ? null : prevLoad(ctx.loadKind, w, pe.increment, ctx.gym);
      return { kind: "reduce", fromWeight: from, toWeight: to, persist: true, reason: `Two sessions below ${repMin} reps at ${fmt(w)}. Drop one step${to !== null ? ` to ${fmt(to)}` : " (one pin lighter)"} and build back up.` };
    }
    return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `First set was below ${repMin} reps at ${fmt(w)}${unit}. Repeat once more.` };
  }

  const gap = !assisted && ctx.loadKind === "dumbbell" && w !== null ? dumbbellGap(w, ctx.gym) : null;
  const extra = gap !== null && gap > 2.5 ? 2 : 0;
  const target = repMax + extra;
  const allHit = working.length >= pe.sets && working.every((s) => (s.reps ?? 0) >= target && rirMeets(s.rir, pe.targetRir));

  if (!allHit) {
    const extraNote = extra && working.every((s) => (s.reps ?? 0) >= repMax) ? ` The next dumbbell is a ${gap} kg jump: get ${target}+ reps on every set first.` : "";
    return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `${repsList} reps at ${fmt(w)}${unit}. Same weight until every set reaches ${target}.${extraNote}` };
  }

  if (assisted) {
    if (w === null || w <= 0) return { kind: "info", fromWeight: from, toWeight: 0, persist: false, reason: "Every set topped the range with no assistance. Time for unassisted reps." };
    const to = pe.increment ? Math.max(0, round(w - pe.increment, 2)) : null;
    return { kind: "increase", fromWeight: from, toWeight: to, persist: true, reason: `All sets hit ${repMax}+ reps at ${fmt(w)} assistance. Use one pin LESS assistance next time${to !== null ? ` (${fmt(to)})` : ""}.` };
  }
  const next = nextLoad(ctx.loadKind, w!, pe.increment, ctx.gym);
  if (next === null && ctx.loadKind !== "pin") {
    return { kind: "hold", fromWeight: from, toWeight: w, persist: false, reason: `All sets topped the range at ${fmt(w)}, but no heavier load is available. Add reps or slow the tempo.` };
  }
  return {
    kind: "increase", fromWeight: from, toWeight: next, persist: true,
    reason: `All ${working.length} sets hit ${target}+ reps (${repsList}) at ${fmt(w)}. ${next === null ? "Move up one pin next time." : `Go to ${fmt(next)} next time.`}`,
  };
}

/**
 * Evaluate the latest performance (history[0]) and decide what changes next time.
 * Returns null when there is nothing to say (no data, deload session, "none" progression).
 */
export function evaluate(pe: ProgramExercise, ctx: EngineContext, history: ExercisePerformance[]): Decision | null {
  if (history.length === 0 || pe.progression === "none" || ctx.loadKind === "bodyweight") return null;
  if (history[0].isDeload) return null; // deload sessions never drive progression
  if (pe.role === "main" && pe.progression === "topset") return evaluateTopSet(pe, ctx, history);
  return evaluateAccessory(pe, ctx, history);
}

/** Shape a persisted decision as a new Recommendation row (without SyncedRecord fields). */
export function toRecommendation(d: Decision, args: { programId: ID; programExerciseId: ID; exerciseId: ID; sessionIds: ID[] }): Omit<Recommendation, "id" | "createdAt" | "updatedAt" | "deletedAt" | "rev"> {
  return {
    programId: args.programId,
    programExerciseId: args.programExerciseId,
    exerciseId: args.exerciseId,
    kind: d.kind,
    fromWeight: d.fromWeight,
    toWeight: d.toWeight,
    reason: d.reason,
    basedOnSessionIds: args.sessionIds,
    status: "pending",
    decidedAt: null,
  };
}
