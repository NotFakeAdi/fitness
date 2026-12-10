/**
 * Energy and macro targets from body stats. Pure: no I/O, no dates read from the clock.
 *
 * - BMR: Mifflin-St Jeor, or Katch-McArdle when a body-fat % is known.
 * - Maintenance (TDEE) = BMR × activity factor.
 * - Goal: weekly rate in % bodyweight (negative = cut), ~7700 kcal per kg.
 * - Target never below max(BMR, 1500 kcal male / 1200 kcal female); a flag says when it was raised.
 * - Protein in g/kg, fat as % of calories (at least 0.6 g/kg), carbs fill the rest.
 *
 * Every value stored in kg, cm, kcal and grams (see lib/types.ts).
 */
import type { NutritionTargets } from "@/lib/types";

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "very" | "athlete";
export type Phase = "cut" | "maintain" | "gain";
export type TargetKey = keyof NutritionTargets;

export const KCAL_PER_KG = 7700;
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

export const ACTIVITY: Record<ActivityLevel, { factor: number; label: string; hint: string }> = {
  sedentary: { factor: 1.2, label: "Sedentary", hint: "Desk job, little exercise" },
  light: { factor: 1.375, label: "Light", hint: "Training 1–2 days a week" },
  moderate: { factor: 1.55, label: "Moderate", hint: "Training 3–4 days a week" },
  very: { factor: 1.725, label: "Very active", hint: "Training 5–6 days a week" },
  athlete: { factor: 1.9, label: "Athlete", hint: "Daily hard training or a physical job" },
};
export const ACTIVITY_LEVELS = Object.keys(ACTIVITY) as ActivityLevel[];

/** Weekly rate presets, % bodyweight per week (magnitudes). */
export const PACES: Record<Exclude<Phase, "maintain">, { pct: number; label: string }[]> = {
  cut: [
    { pct: 0.5, label: "Steady" },
    { pct: 0.75, label: "Moderate" },
    { pct: 1, label: "Fast" },
  ],
  gain: [
    { pct: 0.25, label: "Lean bulk" },
    { pct: 0.5, label: "Bulk" },
  ],
};

export const PROTEIN_PER_KG = { min: 1.6, max: 2.6, cut: 2.0, other: 1.8 } as const;
export const FAT_PCT = { min: 15, max: 40, default: 25 } as const;
export const MIN_FAT_G_PER_KG = 0.6;
export const FIBRE_G_PER_1000_KCAL = 14;
export const WATER_ML_PER_KG = 35;
export const KCAL_FLOOR: Record<Sex, number> = { male: 1500, female: 1200 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r = Math.round;
const round10 = (v: number) => Math.round(v / 10) * 10;

/** Default protein for a phase, g per kg bodyweight. */
export const defaultProteinPerKg = (phase: Phase) => (phase === "cut" ? PROTEIN_PER_KG.cut : PROTEIN_PER_KG.other);

/** Applies a phase's sign to a rate magnitude. Maintain carries no rate. */
export function signedRate(phase: Phase, magnitudePct: number): number {
  if (phase === "cut") return -Math.abs(magnitudePct);
  if (phase === "gain") return Math.abs(magnitudePct);
  return 0;
}

/** Whole years between a birth date and a day (both YYYY-MM-DD). null if unreadable or implausible. */
export function ageFromBirthDate(birth: string | null | undefined, today: string): number | null {
  if (!birth) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!by || !bm || !bd || !ty || !tm || !td) return null;
  const age = ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
  return age >= 0 && age < 130 ? age : null;
}

/** Activity level from training days per week (a sensible default, editable). */
export function activityFromTrainingDays(days: number | null | undefined): ActivityLevel {
  if (days === null || days === undefined || !Number.isFinite(days) || days <= 0) return "sedentary";
  if (days <= 2) return "light";
  if (days <= 4) return "moderate";
  if (days <= 6) return "very";
  return "athlete";
}

/** Mifflin-St Jeor resting energy, kcal/day. */
export function bmrMifflin(p: { sex: Sex; ageYears: number; heightCm: number; weightKg: number }): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears + (p.sex === "male" ? 5 : -161);
}

/** Katch-McArdle resting energy from lean mass, kcal/day. */
export function bmrKatch(weightKg: number, bodyFatPct: number): number {
  return 370 + 21.6 * weightKg * (1 - bodyFatPct / 100);
}

export interface CalcInput {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  /** Optional. When set (3–60), BMR uses Katch-McArdle. */
  bodyFatPct?: number | null;
  activity: ActivityLevel;
  phase: Phase;
  /** % bodyweight per week. Sign is taken from the phase; the magnitude is used. */
  weeklyRatePct: number;
  /** g per kg bodyweight, clamped to 1.6–2.6. Default by phase. */
  proteinPerKg?: number | null;
  /** % of calories from fat, clamped to 15–40. Default 25. */
  fatPct?: number | null;
}

/** Values typed by hand. Each one replaces the calculated value (see calculate()). */
export type Overrides = Partial<Record<TargetKey, number | null>>;

export type CalcWarning = "floor" | "fat_min" | "macros_over";

export interface MacroLine { g: number; kcal: number }

export interface CalcResult {
  bmr: number;
  bmrMethod: "mifflin" | "katch";
  /** Maintenance calories. */
  tdee: number;
  activityFactor: number;
  /** Signed daily energy change from the goal, before the floor. */
  goalDelta: number;
  /** Lowest allowed target. */
  floor: number;
  /** Calories after the goal and floor, before manual overrides. */
  calculatedCalories: number;
  /** Final daily calories. */
  calories: number;
  protein: MacroLine;
  carbs: MacroLine;
  fat: MacroLine;
  fiber: number;
  waterMl: number;
  /** Kilograms per week the goal aims for (signed). */
  kgPerWeek: number;
  proteinPerKg: number;
  fatPct: number;
  /** Keys whose value came from an override. */
  manual: TargetKey[];
  warnings: CalcWarning[];
}

/** Plausible inputs only. Returns the first problem, or null. */
export function inputProblem(i: Partial<CalcInput>): "sex" | "age" | "height" | "weight" | "bodyFat" | null {
  if (i.sex !== "male" && i.sex !== "female") return "sex";
  if (i.ageYears == null || !(i.ageYears >= 13 && i.ageYears <= 100)) return "age";
  if (i.heightCm == null || !(i.heightCm >= 120 && i.heightCm <= 230)) return "height";
  if (i.weightKg == null || !(i.weightKg >= 30 && i.weightKg <= 300)) return "weight";
  if (i.bodyFatPct != null && !(i.bodyFatPct >= 3 && i.bodyFatPct <= 60)) return "bodyFat";
  return null;
}

const usable = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * Targets from body stats, with optional hand-typed values.
 *
 * Overrides, kept predictable:
 * - calories set by hand: protein and fat follow their rules, carbs fill the rest.
 * - protein or fat set by hand: carbs fill the rest of the calories.
 * - carbs set by hand (and calories not): calories become the sum of the macros.
 * - fibre set by hand: used as is.
 */
export function calculate(input: CalcInput, overrides: Overrides = {}): CalcResult {
  const { sex, ageYears, heightCm, weightKg, phase } = input;
  const katch = input.bodyFatPct != null && input.bodyFatPct >= 3 && input.bodyFatPct <= 60;
  const bmr = katch ? bmrKatch(weightKg, input.bodyFatPct!) : bmrMifflin({ sex, ageYears, heightCm, weightKg });
  const factor = ACTIVITY[input.activity].factor;
  const tdee = bmr * factor;

  const rate = phase === "maintain" ? 0 : signedRate(phase, input.weeklyRatePct);
  const kgPerWeek = (weightKg * rate) / 100;
  const goalDelta = (kgPerWeek * KCAL_PER_KG) / 7;
  const floor = Math.max(bmr, KCAL_FLOOR[sex]);
  const raw = tdee + goalDelta;
  const warnings: CalcWarning[] = [];
  let calculated = raw;
  if (raw < floor) {
    calculated = floor;
    warnings.push("floor");
  }
  calculated = round10(calculated);

  const proteinPerKg = clamp(input.proteinPerKg ?? defaultProteinPerKg(phase), PROTEIN_PER_KG.min, PROTEIN_PER_KG.max);
  const fatPct = clamp(input.fatPct ?? FAT_PCT.default, FAT_PCT.min, FAT_PCT.max);

  const manual: TargetKey[] = [];
  const pick = (k: TargetKey, fallback: () => number) => {
    const v = overrides[k];
    if (usable(v)) { manual.push(k); return v; }
    return fallback();
  };

  let calories = pick("calories", () => calculated);
  const protein = pick("protein", () => r(weightKg * proteinPerKg));
  const fat = pick("fat", () => {
    const byPct = (calories * fatPct) / 100 / KCAL_PER_G.fat;
    const min = weightKg * MIN_FAT_G_PER_KG;
    if (byPct < min) warnings.push("fat_min");
    return r(Math.max(byPct, min));
  });
  const fixedKcal = protein * KCAL_PER_G.protein + fat * KCAL_PER_G.fat;
  let carbs: number;
  if (usable(overrides.carbs)) {
    carbs = overrides.carbs;
    manual.push("carbs");
    if (!manual.includes("calories")) calories = r(fixedKcal + carbs * KCAL_PER_G.carbs);
  } else {
    const rest = (calories - fixedKcal) / KCAL_PER_G.carbs;
    if (rest < 0) warnings.push("macros_over");
    carbs = Math.max(0, r(rest));
  }
  const fiber = pick("fiber", () => r((calories / 1000) * FIBRE_G_PER_1000_KCAL));

  return {
    bmr: r(bmr),
    bmrMethod: katch ? "katch" : "mifflin",
    tdee: round10(tdee),
    activityFactor: factor,
    goalDelta: r(goalDelta),
    floor: r(floor),
    calculatedCalories: calculated,
    calories: r(calories),
    protein: { g: protein, kcal: r(protein * KCAL_PER_G.protein) },
    carbs: { g: carbs, kcal: r(carbs * KCAL_PER_G.carbs) },
    fat: { g: fat, kcal: r(fat * KCAL_PER_G.fat) },
    fiber,
    waterMl: Math.round((weightKg * WATER_ML_PER_KG) / 50) * 50,
    kgPerWeek,
    proteinPerKg,
    fatPct,
    manual,
    warnings,
  };
}

/** The result as stored daily targets. */
export function toTargets(res: CalcResult): NutritionTargets {
  return { calories: res.calories, protein: res.protein.g, carbs: res.carbs.g, fat: res.fat.g, fiber: res.fiber };
}

/**
 * True when the latest weight has moved far enough from the weight the targets were
 * based on to be worth recalculating: at least 2 kg or 2.5%.
 */
export function weightDrifted(basisKg: number | null | undefined, latestKg: number | null | undefined): boolean {
  if (!basisKg || !latestKg || basisKg <= 0 || latestKg <= 0) return false;
  const diff = Math.abs(latestKg - basisKg);
  return diff >= 2 - 1e-9 || diff / basisKg >= 0.025 - 1e-9;
}

/** Training days a week from a programme rotation (lift days over rotation length, scaled to 7). */
export function trainingDaysPerWeek(liftDays: number, rotationDays: number): number | null {
  if (!(rotationDays > 0) || liftDays < 0) return null;
  return Math.round((liftDays / rotationDays) * 7);
}
