import type { GymInventory, Settings, WeightUnit } from "./types";
import { kgTo, round, toKg } from "./units";

/**
 * The user's gym: what bar, plates and dumbbells physically exist. Loads, progression and the
 * plate calculator snap to this. Stored in kg on Settings.gym (synced inside the training column).
 */

/**
 * The original owner's gym (E:\Coach\gym.md). Settings rows without `gym` are installs from before
 * the inventory was editable, so they keep reading this and behave exactly as before.
 */
export const OWNER_GYM: GymInventory = {
  barKg: 20,
  platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  /** 1 kg, 2.5 kg steps to 25, then 30, 35, 40, 45. No 27.5 / 32.5. */
  dumbbellsKg: [1, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40, 45],
  smallestBarbellJumpKg: 2.5,
  hasCables: true,
  cableNote: "Uneven stack increments. Progress by the next pin.",
  hasSmith: true,
  smithBarKg: null,
};

/** Evenly spaced weights from..to (inclusive), rounded to 0.01. Empty for nonsense input. */
export function weightRange(from: number, to: number, step: number): number[] {
  if (!(step > 0) || !Number.isFinite(from) || !Number.isFinite(to) || to < from) return [];
  const out: number[] = [];
  for (let i = 0; i <= 400; i++) {
    const v = round(from + i * step, 2);
    if (v > to + 1e-9) break;
    if (v > 0) out.push(v);
  }
  return out;
}

/** A standard commercial gym, in the display unit's native sizes (stored in kg). */
export function standardGym(unit: WeightUnit = "kg"): GymInventory {
  if (unit === "lb") {
    const kg = (lb: number) => round(toKg(lb, "lb"), 4);
    return {
      barKg: kg(45),
      platesKg: [45, 35, 25, 10, 5, 2.5].map(kg),
      dumbbellsKg: weightRange(5, 100, 5).map(kg),
      smallestBarbellJumpKg: kg(5),
      hasCables: true,
      hasSmith: true,
      smithBarKg: null,
    };
  }
  return {
    barKg: 20,
    platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    dumbbellsKg: weightRange(2.5, 50, 2.5),
    smallestBarbellJumpKg: 2.5,
    hasCables: true,
    hasSmith: true,
    smithBarKg: null,
  };
}

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const sortedSet = (xs: unknown, dir: 1 | -1): number[] =>
  Array.isArray(xs) ? [...new Set(xs.filter(positive).map((v) => round(v, 4)))].sort((a, b) => (a - b) * dir) : [];

/**
 * Clean an inventory (it may come from sync or an old backup). Missing / broken parts fall back
 * to `fallback`; plates are sorted heaviest first, dumbbells lightest first, duplicates dropped.
 */
export function normalizeGym(g: Partial<GymInventory> | null | undefined, fallback: GymInventory = OWNER_GYM): GymInventory {
  if (!g || typeof g !== "object") return fallback;
  const plates = sortedSet(g.platesKg, -1);
  const dbs = sortedSet(g.dumbbellsKg, 1);
  return {
    barKg: typeof g.barKg === "number" && Number.isFinite(g.barKg) && g.barKg >= 0 ? g.barKg : fallback.barKg,
    platesKg: plates.length ? plates : [...fallback.platesKg],
    dumbbellsKg: dbs.length ? dbs : [...fallback.dumbbellsKg],
    smallestBarbellJumpKg: positive(g.smallestBarbellJumpKg) ? g.smallestBarbellJumpKg : fallback.smallestBarbellJumpKg,
    hasCables: typeof g.hasCables === "boolean" ? g.hasCables : fallback.hasCables,
    ...(g.cableNote?.trim() ? { cableNote: g.cableNote.trim() } : {}),
    hasSmith: typeof g.hasSmith === "boolean" ? g.hasSmith : fallback.hasSmith,
    smithBarKg: positive(g.smithBarKg) ? g.smithBarKg : null,
    ...(g.machinesNote?.trim() ? { machinesNote: g.machinesNote.trim() } : {}),
  };
}

/**
 * The inventory to use. Settings without `gym` (installs from before it was editable, and the
 * moment before settings load) read the original owner's gym, so nothing changes for them.
 */
export function getGym(s: Pick<Settings, "gym"> | null | undefined): GymInventory {
  return s?.gym ? normalizeGym(s.gym) : OWNER_GYM;
}

/** Plate sizes in the display unit, heaviest first. */
export function gymPlates(gym: GymInventory, unit: WeightUnit): number[] {
  return gym.platesKg.map((p) => round(kgTo(p, unit), 2)).sort((a, b) => b - a);
}

/** Dumbbells between the lightest and heaviest that the rack lacks, on the rack's usual step. */
export function dumbbellGaps(dumbbellsKg: readonly number[]): number[] {
  const db = [...dumbbellsKg].sort((a, b) => a - b);
  if (db.length < 3) return [];
  // The most common spacing is the rack's step (2.5 kg on most racks).
  const counts = new Map<number, number>();
  for (let i = 1; i < db.length; i++) {
    const d = round(db[i] - db[i - 1], 2);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const step = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  if (!(step > 0)) return [];
  // Start the grid where the rack starts using that step (a 1 kg bell before 2.5 kg steps is not a gap).
  const anchor = db.find((v, i) => i < db.length - 1 && round(db[i + 1] - v, 2) === step) ?? db[0];
  const have = new Set(db.map((v) => round(v, 2)));
  return weightRange(anchor, db[db.length - 1], step).filter((v) => !have.has(v));
}
