"use client";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { getSettings, updateSettings } from "@/lib/settings";
import {
  ACTIVITY_LEVELS, FAT_PCT, PACES, ageFromBirthDate, calculate, defaultProteinPerKg, inputProblem, signedRate, toTargets,
  type ActivityLevel, type CalcResult, type Overrides, type Phase, type Sex, type TargetKey,
} from "@/lib/nutrition/calculator";
import type { NutritionPlan, NutritionTargets, Settings } from "@/lib/types";

/** Everything the calculator form edits. Weights in kg, height in cm. */
export interface PlanForm {
  sex: Sex | null;
  birthDate: string | null;
  heightCm: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  activity: ActivityLevel;
  phase: Phase;
  /** Magnitude, % bodyweight per week. */
  ratePct: number;
  proteinPerKg: number;
  fatPct: number;
  /** Hand-typed targets. A key with null = being typed (empty), treated as not set. */
  manual: Overrides;
}

const TARGET_KEYS: TargetKey[] = ["calories", "protein", "carbs", "fat", "fiber"];

export const defaultRate = (phase: Phase) => (phase === "maintain" ? 0 : PACES[phase][0].pct);

/** Only real numbers from an overrides map. */
export function cleanManual(m: Overrides): Partial<NutritionTargets> {
  const out: Partial<NutritionTargets> = {};
  for (const k of TARGET_KEYS) {
    const v = m[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/**
 * Form prefilled from what is already known. Nothing invented: unknown body stats stay null.
 * Activity defaults to the training days when given, otherwise "moderate".
 */
export function formFromSettings(s: Settings, latestKg: number | null, defaultActivity?: ActivityLevel): PlanForm {
  const g = s.goals;
  const plan = g.plan;
  const phase: Phase = g.phase ?? "maintain";
  const rate = g.weeklyRatePct !== null && g.weeklyRatePct !== 0 ? Math.abs(g.weeklyRatePct) : defaultRate(phase);
  let manual: Overrides = plan ? { ...plan.manual } : {};
  // Targets set by hand before the calculator existed: keep them until the user resets.
  if (!plan) manual = cleanManual(s.nutritionTargets);
  return {
    sex: s.profile.sex,
    birthDate: s.profile.birthDate,
    heightCm: s.profile.heightCm,
    weightKg: latestKg ?? plan?.basisWeightKg ?? null,
    bodyFatPct: plan?.bodyFatPct ?? null,
    activity: plan && ACTIVITY_LEVELS.includes(plan.activity) ? plan.activity : defaultActivity ?? "moderate",
    phase,
    ratePct: rate,
    proteinPerKg: plan?.proteinPerKg ?? defaultProteinPerKg(phase),
    fatPct: plan?.fatPct ?? FAT_PCT.default,
    manual,
  };
}

/** Result of the form, or null with the first missing / implausible input. */
export function formResult(f: PlanForm, today: string): { result: CalcResult | null; problem: ReturnType<typeof inputProblem> } {
  const ageYears = ageFromBirthDate(f.birthDate, today);
  const input = {
    sex: f.sex ?? undefined,
    ageYears: ageYears ?? undefined,
    heightCm: f.heightCm ?? undefined,
    weightKg: f.weightKg ?? undefined,
    bodyFatPct: f.bodyFatPct,
  };
  const problem = inputProblem(input);
  if (problem) return { result: null, problem };
  const result = calculate(
    {
      sex: f.sex!, ageYears: ageYears!, heightCm: f.heightCm!, weightKg: f.weightKg!, bodyFatPct: f.bodyFatPct,
      activity: f.activity, phase: f.phase, weeklyRatePct: f.ratePct, proteinPerKg: f.proteinPerKg, fatPct: f.fatPct,
    },
    f.manual,
  );
  return { result, problem: null };
}

function planOf(f: PlanForm, prev?: NutritionPlan): NutritionPlan {
  return {
    activity: f.activity,
    proteinPerKg: f.proteinPerKg,
    fatPct: f.fatPct,
    bodyFatPct: f.bodyFatPct,
    basisWeightKg: f.weightKg,
    manual: cleanManual(f.manual),
    dismissedWeightKg: prev?.dismissedWeightKg ?? null,
  };
}

/** Logs a weigh-in for today when there is none today and it differs from the latest one. */
export async function logWeightIfNew(weightKg: number, today: string): Promise<boolean> {
  const db = getDb();
  const all = (await db.bodyweights.toArray()).filter((b) => !b.deletedAt);
  if (all.some((b) => b.dateKey === today)) return false;
  const latest = all.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  if (latest && Math.abs(latest.weightKg - weightKg) < 0.05) return false;
  await repo.create("bodyweights", { dateKey: today, measuredAt: new Date().toISOString(), weightKg, note: "" });
  return true;
}

/**
 * Saves body stats, goal, calculator inputs and the resulting targets in one settings write.
 * With no result (incomplete inputs) only the typed targets are saved.
 */
export async function savePlan(f: PlanForm, result: CalcResult | null, opts: { weightUnit?: Settings["weightUnit"] } = {}) {
  const cur = await getSettings();
  if (!result) {
    const typed = cleanManual(f.manual);
    await updateSettings({
      ...(opts.weightUnit ? { weightUnit: opts.weightUnit } : {}),
      nutritionTargets: { calories: null, protein: null, carbs: null, fat: null, fiber: null, ...typed },
    });
    return;
  }
  await updateSettings({
    ...(opts.weightUnit ? { weightUnit: opts.weightUnit } : {}),
    profile: { ...cur.profile, sex: f.sex, birthDate: f.birthDate, heightCm: f.heightCm },
    goals: {
      ...cur.goals,
      phase: f.phase,
      weeklyRatePct: f.phase === "maintain" ? null : signedRate(f.phase, f.ratePct),
      plan: planOf(f, cur.goals.plan),
    },
    nutritionTargets: toTargets(result),
  });
}

/**
 * Recalculates the saved plan at a new bodyweight (the "weight changed" prompt).
 * Hand-typed targets are kept. Returns false when the saved inputs are incomplete.
 */
export async function recalcAtWeight(weightKg: number, today: string): Promise<boolean> {
  const s = await getSettings();
  if (!s.goals.plan) return false;
  const f = { ...formFromSettings(s, weightKg), weightKg };
  const { result } = formResult(f, today);
  if (!result) return false;
  await savePlan(f, result);
  return true;
}

export async function dismissWeightPrompt(weightKg: number) {
  const s = await getSettings();
  if (!s.goals.plan) return;
  await updateSettings({ goals: { ...s.goals, plan: { ...s.goals.plan, dismissedWeightKg: weightKg } } });
}

export async function dismissTargetsPrompt() {
  const s = await getSettings();
  await updateSettings({ goals: { ...s.goals, targetsPromptDismissed: true } });
}
