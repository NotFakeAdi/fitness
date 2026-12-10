import { OWNER_GYM } from "@/lib/gym";
import { kgTo, round } from "@/lib/units";
import type { Exercise, GymInventory, LoadType, WeightUnit } from "@/lib/types";

/**
 * Which loads physically exist for an exercise, in the user's gym (`gym`, see lib/gym.ts getGym).
 * Every function takes the inventory last; it defaults to the original owner's gym (OWNER_GYM).
 *  - barbell:   gym.barKg + plate pairs, totals move in gym.smallestBarbellJumpKg steps.
 *  - smith:     plates only (bar weight logged separately / unknown), same steps from 0.
 *  - dumbbell:  the rack in gym.dumbbellsKg (per hand), gaps respected.
 *  - pin:       cable / machine / assisted stacks with uneven, unknown pins. We never invent a pin
 *               value: progression says "next pin" and the user's typed number is kept.
 *  - bodyweight: reps only.
 */
export type LoadKind = "barbell" | "dumbbell" | "smith" | "pin" | "bodyweight";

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

const stepOf = (gym: GymInventory) => (gym.smallestBarbellJumpKg > 0 ? gym.smallestBarbellJumpKg : 2.5);
const rack = (gym: GymInventory) => {
  const db = [...gym.dumbbellsKg].sort((a, b) => a - b);
  return db.length ? db : [0];
};

function stepped(base: number, kg: number, mode: "nearest" | "down" | "up", step: number) {
  const k = (kg - base) / step;
  const r = mode === "down" ? Math.floor(k + 1e-9) : mode === "up" ? Math.ceil(k - 1e-9) : Math.round(k);
  return round(base + Math.max(0, r) * step, 2);
}

/** Snap a load to one that exists. Pins/bodyweight are returned unchanged (stack unknown). */
export function roundLoad(kind: LoadKind, kg: number, mode: "nearest" | "down" | "up" = "nearest", gym: GymInventory = OWNER_GYM): number {
  switch (kind) {
    case "barbell": return stepped(gym.barKg, Math.max(kg, gym.barKg), mode, stepOf(gym));
    case "smith": return stepped(0, Math.max(kg, 0), mode, stepOf(gym));
    case "dumbbell": {
      const DB = rack(gym);
      if (mode === "down") return [...DB].reverse().find((d) => d <= kg + 1e-9) ?? DB[0];
      if (mode === "up") return DB.find((d) => d >= kg - 1e-9) ?? DB[DB.length - 1];
      return DB.reduce((best, d) => (Math.abs(d - kg) < Math.abs(best - kg) ? d : best), DB[0]);
    }
    default: return round(kg, 2);
  }
}

/** Next heavier load that exists. null = "next pin" (unknown stack, no increment set). */
export function nextLoad(kind: LoadKind, kg: number, increment: number | null = null, gym: GymInventory = OWNER_GYM): number | null {
  switch (kind) {
    case "barbell":
    case "smith":
      return roundLoad(kind, kg + (increment ?? stepOf(gym)), "up", gym);
    case "dumbbell": {
      if (increment) return roundLoad(kind, kg + increment, "up", gym);
      return rack(gym).find((d) => d > kg + 1e-9) ?? null;
    }
    case "pin":
      return increment ? round(kg + increment, 2) : null;
    default:
      return null;
  }
}

/** Next lighter load that exists. null = "previous pin" (unknown). */
export function prevLoad(kind: LoadKind, kg: number, increment: number | null = null, gym: GymInventory = OWNER_GYM): number | null {
  const step = stepOf(gym);
  switch (kind) {
    case "barbell":
      return kg - step < gym.barKg - 1e-9 ? null : roundLoad(kind, kg - (increment ?? step), "down", gym);
    case "smith":
      return kg - step < -1e-9 ? null : roundLoad(kind, kg - (increment ?? step), "down", gym);
    case "dumbbell":
      return [...rack(gym)].reverse().find((d) => d < kg - 1e-9) ?? null;
    case "pin":
      return increment ? Math.max(0, round(kg - increment, 2)) : null;
    default:
      return null;
  }
}

/** Gap to the next dumbbell (e.g. 5 kg between 25 and 30). */
export function dumbbellGap(kg: number, gym: GymInventory = OWNER_GYM): number | null {
  const n = rack(gym).find((d) => d > kg + 1e-9);
  return n === undefined ? null : round(n - kg, 2);
}

/**
 * Back-off load for a top set: ~10% lighter, rounded to a load that exists.
 * Dumbbells use the dumbbell one step below the top set (the programme rule).
 * Pins: ~10% lighter, rounded to 0.5 kg; the user picks the nearest pin.
 */
export function backoffLoad(kind: LoadKind, top: number, gym: GymInventory = OWNER_GYM): number | null {
  switch (kind) {
    case "dumbbell": return prevLoad(kind, top, null, gym) ?? top;
    case "barbell":
    case "smith": return roundLoad(kind, top * 0.9, "nearest", gym);
    case "pin": return round(Math.round(top * 0.9 * 2) / 2, 2);
    default: return null;
  }
}

/**
 * A 5–10% reduction that exists. Takes the heaviest available load at or below 95%;
 * if that would be more than 10% lighter, the next load down is used anyway (it is the only option).
 */
export function reduceLoad(kind: LoadKind, kg: number, gym: GymInventory = OWNER_GYM): number | null {
  if (kind === "pin") return round(Math.round(kg * 0.925 * 2) / 2, 2);
  if (kind === "bodyweight") return null;
  const down = roundLoad(kind, kg * 0.95, "down", gym);
  if (down < kg - 1e-9) return down;
  return prevLoad(kind, kg, null, gym);
}

// ------------------------------------------------------------------ plate calculator

/** Standard plates per unit, heaviest first (fallback when no inventory is passed). */
export const STANDARD_PLATES: Record<WeightUnit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

export type BarPreset = "standard" | "womens" | "ez" | "custom";

/** Bar presets in both units. EZ bars vary by maker: the value is a typical one, editable via "custom". */
export const BAR_PRESETS: Record<Exclude<BarPreset, "custom">, { label: string; kg: number; lb: number; note?: string }> = {
  standard: { label: "Standard", kg: 20, lb: 45 },
  womens: { label: "Light bar", kg: 15, lb: 35 },
  ez: { label: "EZ bar", kg: 10, lb: 25, note: "Typical EZ bar weight. Yours may differ: use Custom if so." },
};

/**
 * Bar weight in the display unit. `customKg` (stored in kg like every weight) is used for
 * the "custom" preset; when it is missing the standard bar is assumed. `gymBarKg` (the user's
 * gym inventory bar) replaces the "standard" preset when given.
 */
export function barWeightFor(preset: BarPreset, unit: WeightUnit, customKg?: number | null, gymBarKg?: number | null): number {
  const standard = gymBarKg !== null && gymBarKg !== undefined && Number.isFinite(gymBarKg) && gymBarKg >= 0 ? round(kgTo(gymBarKg, unit), 2) : BAR_PRESETS.standard[unit];
  if (preset === "custom") {
    if (customKg !== null && customKg !== undefined && Number.isFinite(customKg) && customKg >= 0) return round(kgTo(customKg, unit), 2);
    return standard;
  }
  if (preset === "standard") return standard;
  return BAR_PRESETS[preset][unit];
}

export interface PlateOptions {
  unit: WeightUnit;
  /** Bar weight in `unit`. 0 = plates-only (Smith machine logging). */
  bar: number;
  /** Available plate sizes in `unit` (any order). Defaults to STANDARD_PLATES[unit]. */
  plates?: readonly number[];
}

export interface PlateBreakdown {
  unit: WeightUnit;
  /** Requested total in `unit` (negative / non-finite input is treated as 0). */
  target: number;
  bar: number;
  /** Plates on ONE side, heaviest first, one entry per plate (e.g. [20, 10, 2.5]). */
  perSide: number[];
  /** Same plates grouped: [{ plate: 20, count: 1 }, ...], heaviest first. */
  perSideGrouped: { plate: number; count: number }[];
  /** Weight of the plates on one side. */
  perSideWeight: number;
  /** What the bar actually weighs when loaded like this (bar + 2 × perSideWeight). */
  total: number;
  /**
   * target − total, rounded to 0.01. 0 when exact. Positive = this much could not be loaded
   * (smaller than the smallest plate pair). Negative only when the target is below the bar.
   */
  remainder: number;
  exact: boolean;
  /** Target is lighter than the empty bar: total is just the bar. */
  belowBar: boolean;
}

const r2 = (v: number) => round(v, 2);

/**
 * Greedy per-side plate breakdown. Works in whatever unit the options are in
 * (the calculator works in the display unit; convert with kgTo / toKg at the edges).
 */
export function platesPerSide(target: number, opts: PlateOptions): PlateBreakdown {
  const unit = opts.unit;
  const bar = r2(Math.max(0, Number.isFinite(opts.bar) ? opts.bar : 0));
  const want = r2(Number.isFinite(target) && target > 0 ? target : 0);
  const sizes = [...(opts.plates ?? STANDARD_PLATES[unit])].filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => b - a);

  if (want < bar) {
    return { unit, target: want, bar, perSide: [], perSideGrouped: [], perSideWeight: 0, total: bar, remainder: r2(want - bar), exact: false, belowBar: true };
  }

  let left = r2((want - bar) / 2);
  const perSide: number[] = [];
  for (const p of sizes) {
    while (left + 1e-9 >= p) {
      perSide.push(p);
      left = r2(left - p);
    }
  }
  const side = r2(perSide.reduce((a, b) => a + b, 0));
  const total = r2(bar + side * 2);
  const remainder = r2(want - total);
  const perSideGrouped: { plate: number; count: number }[] = [];
  for (const p of perSide) {
    const last = perSideGrouped[perSideGrouped.length - 1];
    if (last && last.plate === p) last.count++;
    else perSideGrouped.push({ plate: p, count: 1 });
  }
  return { unit, target: want, bar, perSide, perSideGrouped, perSideWeight: side, total, remainder, exact: remainder === 0, belowBar: false };
}

/** Smallest total jump that is loadable: one pair of the smallest plate (2.5 kg / 5 lb). */
export function plateStep(unit: WeightUnit, plates: readonly number[] = STANDARD_PLATES[unit]): number {
  const min = Math.min(...plates.filter((p) => p > 0));
  return Number.isFinite(min) ? r2(min * 2) : unit === "kg" ? 2.5 : 5;
}

/** Snap a total (in `unit`) to the nearest loadable one: bar + k × plateStep, never below the bar. */
export function snapToLoadable(total: number, opts: PlateOptions, mode: "nearest" | "down" | "up" = "nearest"): number {
  const bar = Math.max(0, opts.bar);
  const step = plateStep(opts.unit, opts.plates);
  const k = (Math.max(total, bar) - bar) / step;
  const n = mode === "down" ? Math.floor(k + 1e-9) : mode === "up" ? Math.ceil(k - 1e-9) : Math.round(k);
  return r2(bar + Math.max(0, n) * step);
}

/** Whether the plate calculator applies: barbells (bar + plates) and Smith (plates only). */
export function plateModeFor(loadType: LoadType, equipment?: Exercise["equipment"]): "barbell" | "plates" | null {
  if (loadType === "plates") return "plates";
  if (loadType !== "weight") return null;
  if (equipment === undefined || equipment === "barbell") return "barbell";
  if (equipment === "smith") return "plates";
  return null;
}
