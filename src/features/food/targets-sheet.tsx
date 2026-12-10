"use client";
import type { NutritionTargets } from "@/lib/types";
import { MACRO_KEYS } from "@/lib/food/totals";

export const hasTargets = (t: NutritionTargets | undefined | null) => !!t && MACRO_KEYS.some((k) => t[k] !== null);

/** The food page's targets editor is the calculator sheet. */
export { TargetsCalculatorSheet as TargetsSheet } from "@/features/nutrition/targets-sheet";
