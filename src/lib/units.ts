import type { WeightUnit } from "./types";

export const KG_PER_LB = 0.45359237;

export const kgTo = (kg: number, unit: WeightUnit) => (unit === "kg" ? kg : kg / KG_PER_LB);
export const toKg = (v: number, unit: WeightUnit) => (unit === "kg" ? v : v * KG_PER_LB);

/** Round only for display. Internally keep full precision. */
export function fmtNum(v: number | null | undefined, maxDecimals = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: maxDecimals, minimumFractionDigits: 0 }).format(v);
}

export function fmtWeight(kg: number | null | undefined, unit: WeightUnit = "kg", maxDecimals = 2) {
  if (kg === null || kg === undefined) return "–";
  return `${fmtNum(kgTo(kg, unit), maxDecimals)} ${unit}`;
}

/** Floating-point-safe rounding for display or when snapping to available loads. */
export function round(v: number, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round((v + Number.EPSILON) * f) / f;
}

/** Epley estimated 1RM. Only meaningful for 1-12 reps. */
export function e1rm(weight: number, reps: number): number | null {
  if (!weight || !reps || reps < 1) return null;
  if (reps === 1) return weight;
  if (reps > 12) return null;
  return weight * (1 + reps / 30);
}
