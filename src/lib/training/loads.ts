import { GYM } from "@/lib/seed/program";
import { round } from "@/lib/units";
import type { Exercise } from "@/lib/types";

/**
 * Which loads physically exist for an exercise.
 *  - barbell:   20 kg bar + plate pairs. The smallest pair is 2 × 1.25 kg, so totals move in 2.5 kg steps.
 *  - smith:     plates only (bar weight unknown), 2.5 kg steps from 0.
 *  - dumbbell:  the rack in GYM.dumbbellsKg (per hand). No 27.5 / 32.5.
 *  - pin:       cable / machine / assisted stacks with uneven, unknown pins. We never invent a pin
 *               value: progression says "next pin" and the user's typed number is kept.
 *  - bodyweight: reps only.
 */
export type LoadKind = "barbell" | "dumbbell" | "smith" | "pin" | "bodyweight";

const STEP = GYM.smallestBarbellJumpKg; // 2.5

export function loadKindFor(ex: Pick<Exercise, "equipment" | "loadType"> | null | undefined, exerciseId = ""): LoadKind {
  if (ex) {
    if (ex.loadType === "plates") return "smith";
    if (ex.loadType === "assisted") return "pin";
    if (ex.loadType === "bodyweight") return "bodyweight";
    switch (ex.equipment) {
      case "barbell": return "barbell";
      case "dumbbell": return "dumbbell";
      case "smith": return "smith";
      case "bodyweight": return "bodyweight";
      default: return "pin";
    }
  }
  // Fallback while the exercise library is loading: infer from the stable id.
  const id = exerciseId.toLowerCase();
  if (id.includes("smith")) return "smith";
  if (id.includes("assisted")) return "pin";
  if (/(^|-)db(-|$)|dumbbell|hammer-curl/.test(id)) return "dumbbell";
  if (/barbell|back-squat|skull-crusher|(^|-)rdl/.test(id)) return "barbell";
  if (/crunch|bodyweight|plank/.test(id)) return id.includes("cable") ? "pin" : "bodyweight";
  return "pin";
}

/** Lower-body main lifts get the larger 4-week rate cap (squat, RDL, hinge/lunge patterns). */
export function isLowerBody(ex: Pick<Exercise, "pattern"> | null | undefined, exerciseId = ""): boolean {
  if (ex) return ex.pattern === "squat" || ex.pattern === "hinge" || ex.pattern === "lunge";
  return /squat|rdl|deadlift|lunge|leg-press/.test(exerciseId);
}

const DB = [...GYM.dumbbellsKg].sort((a, b) => a - b);

function stepped(base: number, kg: number, mode: "nearest" | "down" | "up") {
  const k = (kg - base) / STEP;
  const r = mode === "down" ? Math.floor(k + 1e-9) : mode === "up" ? Math.ceil(k - 1e-9) : Math.round(k);
  return round(base + Math.max(0, r) * STEP, 2);
}

/** Snap a load to one that exists. Pins/bodyweight are returned unchanged (stack unknown). */
export function roundLoad(kind: LoadKind, kg: number, mode: "nearest" | "down" | "up" = "nearest"): number {
  switch (kind) {
    case "barbell": return stepped(GYM.barKg, Math.max(kg, GYM.barKg), mode);
    case "smith": return stepped(0, Math.max(kg, 0), mode);
    case "dumbbell": {
      if (mode === "down") return [...DB].reverse().find((d) => d <= kg + 1e-9) ?? DB[0];
      if (mode === "up") return DB.find((d) => d >= kg - 1e-9) ?? DB[DB.length - 1];
      return DB.reduce((best, d) => (Math.abs(d - kg) < Math.abs(best - kg) ? d : best), DB[0]);
    }
    default: return round(kg, 2);
  }
}

/** Next heavier load that exists. null = "next pin" (unknown stack, no increment set). */
export function nextLoad(kind: LoadKind, kg: number, increment: number | null = null): number | null {
  switch (kind) {
    case "barbell":
    case "smith":
      return roundLoad(kind, kg + (increment ?? STEP), "up");
    case "dumbbell": {
      if (increment) return roundLoad(kind, kg + increment, "up");
      return DB.find((d) => d > kg + 1e-9) ?? null;
    }
    case "pin":
      return increment ? round(kg + increment, 2) : null;
    default:
      return null;
  }
}

/** Next lighter load that exists. null = "previous pin" (unknown). */
export function prevLoad(kind: LoadKind, kg: number, increment: number | null = null): number | null {
  switch (kind) {
    case "barbell":
      return kg - STEP < GYM.barKg - 1e-9 ? null : roundLoad(kind, kg - (increment ?? STEP), "down");
    case "smith":
      return kg - STEP < -1e-9 ? null : roundLoad(kind, kg - (increment ?? STEP), "down");
    case "dumbbell":
      return [...DB].reverse().find((d) => d < kg - 1e-9) ?? null;
    case "pin":
      return increment ? Math.max(0, round(kg - increment, 2)) : null;
    default:
      return null;
  }
}

/** Gap to the next dumbbell (e.g. 5 kg between 25 and 30). */
export function dumbbellGap(kg: number): number | null {
  const n = DB.find((d) => d > kg + 1e-9);
  return n === undefined ? null : round(n - kg, 2);
}

/**
 * Back-off load for a top set: ~10% lighter, rounded to a load that exists.
 * Dumbbells use the dumbbell one step below the top set (the programme rule).
 * Pins: ~10% lighter, rounded to 0.5 kg; the user picks the nearest pin.
 */
export function backoffLoad(kind: LoadKind, top: number): number | null {
  switch (kind) {
    case "dumbbell": return prevLoad(kind, top) ?? top;
    case "barbell":
    case "smith": return roundLoad(kind, top * 0.9, "nearest");
    case "pin": return round(Math.round(top * 0.9 * 2) / 2, 2);
    default: return null;
  }
}

/**
 * A 5–10% reduction that exists. Takes the heaviest available load at or below 95%;
 * if that would be more than 10% lighter, the next load down is used anyway (it is the only option).
 */
export function reduceLoad(kind: LoadKind, kg: number): number | null {
  if (kind === "pin") return round(Math.round(kg * 0.925 * 2) / 2, 2);
  if (kind === "bodyweight") return null;
  const down = roundLoad(kind, kg * 0.95, "down");
  if (down < kg - 1e-9) return down;
  return prevLoad(kind, kg);
}
