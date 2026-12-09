import type { Settings, WeightUnit } from "@/lib/types";
import { fmtNum, kgTo, toKg } from "@/lib/units";

export type LengthUnit = "cm" | "in";
export type DistanceUnit = "km" | "mi";

export const CM_PER_IN = 2.54;
export const KM_PER_MI = 1.609344;

/** Imperial weight implies imperial lengths and distances. */
export const lengthUnitOf = (s: Pick<Settings, "weightUnit"> | undefined): LengthUnit => (s?.weightUnit === "lb" ? "in" : "cm");
export const distanceUnitOf = (s: Pick<Settings, "weightUnit"> | undefined): DistanceUnit => (s?.weightUnit === "lb" ? "mi" : "km");

export const cmTo = (cm: number, u: LengthUnit) => (u === "cm" ? cm : cm / CM_PER_IN);
export const toCm = (v: number, u: LengthUnit) => (u === "cm" ? v : v * CM_PER_IN);
export const kmTo = (km: number, u: DistanceUnit) => (u === "km" ? km : km / KM_PER_MI);
export const toKm = (v: number, u: DistanceUnit) => (u === "km" ? v : v * KM_PER_MI);

export { kgTo, toKg, fmtNum };

export function fmtLen(cm: number | null | undefined, u: LengthUnit, d = 1) {
  return cm === null || cm === undefined ? "–" : `${fmtNum(cmTo(cm, u), d)} ${u}`;
}
export function fmtKg(kg: number | null | undefined, u: WeightUnit, d = 1) {
  return kg === null || kg === undefined ? "–" : `${fmtNum(kgTo(kg, u), d)} ${u}`;
}
/** Signed, e.g. "+1.2" / "−0.4" (true minus sign). */
export function signed(v: number | null | undefined, d = 1, suffix = "") {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const r = Number(v.toFixed(d));
  const s = fmtNum(Math.abs(r), d);
  return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${s}${suffix}`;
}
export function fmtMinutes(min: number) {
  if (min < 60) return `${fmtNum(min, 0)} min`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
export function prettySlug(id: string) {
  const s = id.replace(/[-_]+/g, " ").replace(/\bdb\b/gi, "DB").replace(/\bohp\b/gi, "OHP").replace(/\brdl\b/gi, "RDL");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
