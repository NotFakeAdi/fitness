import { describe, expect, it } from "vitest";
import {
  activityFromTrainingDays, ageFromBirthDate, bmrKatch, bmrMifflin, calculate, defaultProteinPerKg, inputProblem,
  signedRate, toTargets, trainingDaysPerWeek, weightDrifted, type CalcInput,
} from "./calculator";

const man: CalcInput = { sex: "male", ageYears: 30, heightCm: 180, weightKg: 80, activity: "moderate", phase: "cut", weeklyRatePct: 0.5 };
const woman: CalcInput = { sex: "female", ageYears: 30, heightCm: 165, weightKg: 60, activity: "sedentary", phase: "maintain", weeklyRatePct: 0 };

describe("BMR", () => {
  it("Mifflin-St Jeor", () => {
    expect(bmrMifflin({ sex: "male", ageYears: 30, heightCm: 180, weightKg: 80 })).toBeCloseTo(1780);
    expect(bmrMifflin({ sex: "female", ageYears: 30, heightCm: 165, weightKg: 60 })).toBeCloseTo(1320.25);
  });
  it("Katch-McArdle", () => {
    expect(bmrKatch(80, 15)).toBeCloseTo(1838.8);
  });
  it("uses Katch-McArdle only with a plausible body-fat %", () => {
    expect(calculate({ ...man, bodyFatPct: 15 }).bmrMethod).toBe("katch");
    expect(calculate({ ...man, bodyFatPct: 15 }).bmr).toBe(1839);
    expect(calculate({ ...man, bodyFatPct: null }).bmrMethod).toBe("mifflin");
    expect(calculate({ ...man, bodyFatPct: 90 }).bmrMethod).toBe("mifflin");
  });
});

describe("calculate", () => {
  it("cut: maintenance, deficit and macros", () => {
    const r = calculate(man);
    expect(r.bmr).toBe(1780);
    expect(r.tdee).toBe(2760); // 1780 × 1.55 = 2759
    expect(r.kgPerWeek).toBeCloseTo(-0.4);
    expect(r.goalDelta).toBe(-440);
    expect(r.calories).toBe(2320);
    expect(r.protein).toEqual({ g: 160, kcal: 640 }); // 2.0 g/kg on a cut
    expect(r.fat).toEqual({ g: 64, kcal: 576 }); // 25 %
    expect(r.carbs.g).toBe(276);
    expect(r.fiber).toBe(32);
    expect(r.waterMl).toBe(2800);
    expect(r.warnings).toEqual([]);
    expect(r.manual).toEqual([]);
  });

  it("maintain: target equals maintenance, protein 1.8 g/kg", () => {
    const r = calculate(woman);
    expect(r.goalDelta).toBe(0);
    expect(r.calories).toBe(1580);
    expect(r.protein.g).toBe(108);
  });

  it("gain adds a surplus", () => {
    const r = calculate({ ...man, phase: "gain", weeklyRatePct: 0.25 });
    expect(r.goalDelta).toBe(220);
    expect(r.calories).toBe(2980);
  });

  it("rate sign comes from the phase", () => {
    expect(calculate({ ...man, weeklyRatePct: -0.5 }).calories).toBe(calculate(man).calories);
    expect(calculate({ ...man, phase: "maintain", weeklyRatePct: 1 }).goalDelta).toBe(0);
  });

  it("never goes below max(BMR, sex floor) and flags it", () => {
    const r = calculate({ ...woman, phase: "cut", weeklyRatePct: 1 });
    expect(r.floor).toBe(1320);
    expect(r.calories).toBe(1320);
    expect(r.warnings).toContain("floor");
    // A small woman: the 1200 kcal floor is above BMR.
    const small = calculate({ sex: "female", ageYears: 60, heightCm: 150, weightKg: 45, activity: "sedentary", phase: "cut", weeklyRatePct: 1 });
    expect(small.floor).toBe(1200);
    expect(small.calories).toBe(1200);
  });

  it("clamps protein and fat settings", () => {
    expect(calculate({ ...man, proteinPerKg: 5 }).proteinPerKg).toBe(2.6);
    expect(calculate({ ...man, proteinPerKg: 1 }).proteinPerKg).toBe(1.6);
    expect(calculate({ ...man, fatPct: 80 }).fatPct).toBe(40);
  });

  it("keeps fat at least 0.6 g/kg", () => {
    const r = calculate({ ...woman, weightKg: 120, phase: "cut", weeklyRatePct: 1, fatPct: 15 });
    expect(r.fat.g).toBe(72);
    expect(r.warnings).toContain("fat_min");
  });

  it("carbs never negative", () => {
    const r = calculate({ ...woman, phase: "cut", weeklyRatePct: 1, proteinPerKg: 2.6, fatPct: 40 });
    expect(r.carbs.g).toBeGreaterThanOrEqual(0);
    const forced = calculate(man, { calories: 800 });
    expect(forced.carbs.g).toBe(0);
    expect(forced.warnings).toContain("macros_over");
  });

  it("default protein by phase", () => {
    expect(defaultProteinPerKg("cut")).toBe(2);
    expect(defaultProteinPerKg("gain")).toBe(1.8);
  });
});

describe("overrides", () => {
  it("manual calories: protein fixed, fat by %, carbs fill the rest", () => {
    const r = calculate(man, { calories: 2000 });
    expect(r.calories).toBe(2000);
    expect(r.protein.g).toBe(160);
    expect(r.fat.g).toBe(56);
    expect(r.carbs.g).toBe(Math.round((2000 - 640 - 56 * 9) / 4));
    expect(r.manual).toEqual(["calories"]);
    expect(r.calculatedCalories).toBe(2320);
  });

  it("manual protein: calories hold, carbs shrink", () => {
    const r = calculate(man, { protein: 200 });
    expect(r.calories).toBe(2320);
    expect(r.carbs.g).toBe(Math.round((2320 - 800 - 576) / 4));
  });

  it("manual carbs: calories follow the macros", () => {
    const r = calculate(man, { carbs: 300 });
    expect(r.carbs.g).toBe(300);
    expect(r.calories).toBe(160 * 4 + 64 * 9 + 300 * 4);
  });

  it("manual calories and carbs: calories stay as typed", () => {
    expect(calculate(man, { calories: 2500, carbs: 300 }).calories).toBe(2500);
  });

  it("null or negative overrides are ignored", () => {
    expect(calculate(man, { calories: null, protein: -5 }).manual).toEqual([]);
  });

  it("toTargets maps the result", () => {
    expect(toTargets(calculate(man))).toEqual({ calories: 2320, protein: 160, carbs: 276, fat: 64, fiber: 32 });
  });
});

describe("helpers", () => {
  it("age from birth date", () => {
    expect(ageFromBirthDate("1995-06-15", "2026-06-14")).toBe(30);
    expect(ageFromBirthDate("1995-06-15", "2026-06-15")).toBe(31);
    expect(ageFromBirthDate(null, "2026-06-15")).toBeNull();
    expect(ageFromBirthDate("bad", "2026-06-15")).toBeNull();
  });

  it("activity from training days", () => {
    expect(activityFromTrainingDays(null)).toBe("sedentary");
    expect(activityFromTrainingDays(0)).toBe("sedentary");
    expect(activityFromTrainingDays(2)).toBe("light");
    expect(activityFromTrainingDays(4)).toBe("moderate");
    expect(activityFromTrainingDays(6)).toBe("very");
    expect(activityFromTrainingDays(7)).toBe("athlete");
  });

  it("training days from a rotation", () => {
    expect(trainingDaysPerWeek(4, 7)).toBe(4);
    expect(trainingDaysPerWeek(3, 4)).toBe(5);
    expect(trainingDaysPerWeek(3, 0)).toBeNull();
  });

  it("signed rate", () => {
    expect(signedRate("cut", 0.5)).toBe(-0.5);
    expect(signedRate("gain", -0.25)).toBe(0.25);
    expect(signedRate("maintain", 1)).toBe(0);
  });

  it("weight drift: 2 kg or 2.5 %", () => {
    expect(weightDrifted(80, 81.9)).toBe(false);
    expect(weightDrifted(80, 82)).toBe(true);
    expect(weightDrifted(60, 58.5)).toBe(true); // 2.5 %
    expect(weightDrifted(60, 58.6)).toBe(false);
    expect(weightDrifted(null, 80)).toBe(false);
  });

  it("input problems", () => {
    expect(inputProblem(man)).toBeNull();
    expect(inputProblem({ ...man, sex: undefined })).toBe("sex");
    expect(inputProblem({ ...man, ageYears: 8 })).toBe("age");
    expect(inputProblem({ ...man, heightCm: 5.9 })).toBe("height");
    expect(inputProblem({ ...man, weightKg: 0 })).toBe("weight");
    expect(inputProblem({ ...man, bodyFatPct: 80 })).toBe("bodyFat");
  });
});
