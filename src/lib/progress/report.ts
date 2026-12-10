import type { CardioEntry, CheckIn, DateKey, Exercise, FoodEntry, LoadType, NutritionTargets, WeightUnit, WorkoutSession, WorkoutSet } from "../types";
import { kgTo } from "../units";
import { weekStart } from "../time";
import type { DateRange } from "./range";
import { clipToToday, eachDay, inRange, previousRange, rangeDays } from "./range";
import { groupBy, mean, pctChange } from "./stats";
import {
  MAIN_LIFTS, firstLast, performedSets, sessionHistory, weeklyVolume, type WeeklyVolume,
} from "./strength";
import { dailyWeights, rateBetween, rateOfChange, weeklyAverages, type WeeklyWeight, type WeightRate, type WeighIn } from "./bodyweight";
import { minutesByType } from "./cardio";
import { checkInAverages, type CheckInAverages } from "./recovery";

export type MacroKey = "calories" | "protein" | "carbs" | "fat" | "fiber";
export const MACROS: MacroKey[] = ["calories", "protein", "carbs", "fat", "fiber"];

/** Shape returned by lib/food/totals.ts sumNutrients (injected so this module stays pure). */
export interface NutrientSumLike {
  totals: Record<MacroKey, number | null>;
  unknown: Record<MacroKey, number>;
  count: number;
}

export interface ReportInput {
  range: DateRange;
  today: DateKey;
  sessions: readonly WorkoutSession[];
  sets: readonly WorkoutSet[];
  exercises: ReadonlyMap<string, Pick<Exercise, "name" | "loadType" | "primaryMuscles">>;
  bodyweights: readonly WeighIn[];
  foodEntries: readonly FoodEntry[];
  cardio: readonly CardioEntry[];
  checkins: readonly CheckIn[];
  sumNutrients: (entries: FoodEntry[]) => NutrientSumLike;
  plannedLiftDaysPerWeek?: number;
  mainLifts?: readonly string[];
  /** Weekly loss guide in % bodyweight (positive number). */
  lossGuidePct?: number;
  targets?: NutritionTargets | null;
  phase?: "cut" | "maintain" | "gain" | null;
  /** Unit for weights in the observation sentences (report numbers stay in kg). Default kg. */
  weightUnit?: WeightUnit;
}

export type ObservationTone = "good" | "warn" | "info";
export interface Observation { tone: ObservationTone; text: string }

export interface StrengthChange {
  exerciseId: string;
  name: string;
  first: { dateKey: DateKey; v: number };
  last: { dateKey: DateKey; v: number };
  change: number;
  changePct: number | null;
  sessions: number;
}

export interface Report {
  range: DateRange;
  /** Days of the period up to today (whole period if it is in the past). */
  elapsed: DateRange;
  daysInPeriod: number;
  daysElapsed: number;
  isCurrent: boolean;
  training: {
    completed: number;
    abandoned: number;
    interrupted: number;
    other: number;
    liftingDays: number;
    plannedFull: number;
    plannedSoFar: number;
    consistencyPct: number | null;
    sessions: { id: string; name: string; dateKey: DateKey; status: WorkoutSession["status"] }[];
  };
  strength: { changes: StrengthChange[]; noData: string[] };
  volume: { weekly: WeeklyVolume[]; totalKg: number; sets: number; prevTotalKg: number; prevSets: number; changePct: number | null };
  bodyweight: {
    weighIns: number;
    days: number;
    weekly: WeeklyWeight[];
    periodAvg: number | null;
    prevAvg: number | null;
    min: number | null;
    max: number | null;
    rate: WeightRate | null;
  };
  nutrition: {
    entries: number;
    daysLogged: number;
    completeness: number; // 0..1 over elapsed days
    totals: Record<MacroKey, number | null>;
    avgPerLoggedDay: Record<MacroKey, number | null>;
    unknown: Record<MacroKey, number>;
    perDay: { dateKey: DateKey; calories: number | null; protein: number | null; entries: number }[];
  };
  cardio: { minutes: number; sessions: number; byType: { type: CardioEntry["type"]; minutes: number; sessions: number }[]; perWeek: number | null; prevMinutes: number };
  recovery: CheckInAverages;
  observations: Observation[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const fmt = (v: number, d = 1) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: d }).format(v);

export function buildReport(input: ReportInput): Report {
  const { range, today } = input;
  const planned = input.plannedLiftDaysPerWeek ?? 6;
  const guide = input.lossGuidePct ?? 1;
  const elapsed = clipToToday(range, today);
  const isCurrent = today >= range.start && today <= range.end;
  const daysInPeriod = rangeDays(range);
  const daysElapsed = today < range.start ? 0 : rangeDays(elapsed);
  const prev = previousRange(range);

  // ---------------------------------------------------------------- training
  const inPeriod = input.sessions.filter((s) => !s.deletedAt && inRange(s.dateKey, range) && s.status !== "scheduled");
  const completed = inPeriod.filter((s) => s.status === "completed");
  const abandoned = inPeriod.filter((s) => s.status === "abandoned").length;
  const interrupted = inPeriod.filter((s) => s.status === "interrupted").length;
  const liftingDays = new Set(completed.map((s) => s.dateKey)).size;
  const plannedFull = Math.round((planned * daysInPeriod) / 7);
  const plannedSoFar = Math.round((planned * daysElapsed) / 7);
  const training = {
    completed: completed.length,
    abandoned,
    interrupted,
    other: inPeriod.length - completed.length - abandoned - interrupted,
    liftingDays,
    plannedFull,
    plannedSoFar,
    consistencyPct: plannedSoFar > 0 ? Math.min(100, (liftingDays / plannedSoFar) * 100) : null,
    sessions: inPeriod
      .map((s) => ({ id: s.id, name: s.name, dateKey: s.dateKey, status: s.status }))
      .sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1)),
  };

  // ---------------------------------------------------------------- strength
  const changes: StrengthChange[] = [];
  const noData: string[] = [];
  for (const id of input.mainLifts ?? MAIN_LIFTS) {
    const ex = input.exercises.get(id);
    const loadType: LoadType = ex?.loadType ?? "weight";
    const hist = sessionHistory(performedSets(input.sets, input.sessions, { exerciseId: id, loadType }), loadType);
    const fl = firstLast(hist, range, (h) => h.bestE1rm);
    const name = ex?.name ?? id;
    if (!fl || fl.sessions < 1) { noData.push(name); continue; }
    changes.push({ exerciseId: id, name, first: fl.first, last: fl.last, change: fl.change, changePct: fl.changePct, sessions: fl.sessions });
  }

  // ---------------------------------------------------------------- volume
  const loadTypes = new Map<string, LoadType>();
  for (const [id, ex] of input.exercises) loadTypes.set(id, ex.loadType);
  const allPerformed = performedSets(input.sets, input.sessions);
  const cur = allPerformed.filter((p) => inRange(p.dateKey, range));
  const before = allPerformed.filter((p) => inRange(p.dateKey, prev));
  const tonnage = (xs: typeof cur) => xs.reduce((s, x) => (loadTypes.get(x.exerciseId) === "assisted" || x.weight === null ? s : s + x.weight * x.reps), 0);
  const totalKg = tonnage(cur), prevTotalKg = tonnage(before);
  const volume = {
    weekly: weeklyVolume(cur, loadTypes),
    totalKg,
    sets: cur.length,
    prevTotalKg,
    prevSets: before.length,
    changePct: prevTotalKg > 0 && totalKg > 0 ? pctChange(prevTotalKg, totalKg) : null,
  };

  // ---------------------------------------------------------------- bodyweight
  const bwLive = input.bodyweights.filter((b) => !b.deletedAt);
  const bwIn = bwLive.filter((b) => inRange(b.dateKey, range));
  const dailyIn = dailyWeights(bwIn);
  const weeklyAll = weeklyAverages(bwLive.filter((b) => b.dateKey <= range.end));
  const weeklyIn = weeklyAll.filter((w) => w.weekStart >= weekStart(range.start));
  let rate: WeightRate | null = null;
  if (weeklyIn.length >= 2) rate = rateBetween(weeklyIn[0], weeklyIn[weeklyIn.length - 1]);
  else if (weeklyIn.length === 1) rate = rateOfChange(weeklyAll.filter((w) => w.weekStart <= weeklyIn[0].weekStart), 1, 4);
  const bodyweight = {
    weighIns: bwIn.length,
    days: dailyIn.length,
    weekly: weeklyIn,
    periodAvg: mean(dailyIn.map((d) => d.weightKg)),
    prevAvg: mean(dailyWeights(bwLive.filter((b) => inRange(b.dateKey, prev))).map((d) => d.weightKg)),
    min: dailyIn.length ? Math.min(...dailyIn.map((d) => d.weightKg)) : null,
    max: dailyIn.length ? Math.max(...dailyIn.map((d) => d.weightKg)) : null,
    rate,
  };

  // ---------------------------------------------------------------- nutrition
  const food = input.foodEntries.filter((f) => !f.deletedAt && inRange(f.dateKey, range));
  const byDay = groupBy(food, (f) => f.dateKey);
  const sumAll = input.sumNutrients(food);
  const perDay = eachDay(range)
    .filter((k) => byDay.has(k))
    .map((k) => {
      const s = input.sumNutrients(byDay.get(k)!);
      return { dateKey: k, sums: s };
    });
  const avgPerLoggedDay = {} as Record<MacroKey, number | null>;
  for (const k of MACROS) avgPerLoggedDay[k] = mean(perDay.map((d) => d.sums.totals[k]).filter((v): v is number => v !== null));
  const totals = {} as Record<MacroKey, number | null>;
  for (const k of MACROS) totals[k] = sumAll.totals[k] ?? null;
  const nutrition = {
    entries: sumAll.count,
    daysLogged: perDay.length,
    completeness: daysElapsed > 0 ? Math.min(1, perDay.filter((d) => d.dateKey <= elapsed.end).length / daysElapsed) : 0,
    totals,
    avgPerLoggedDay,
    unknown: sumAll.unknown,
    perDay: perDay.map((d) => ({ dateKey: d.dateKey, calories: d.sums.totals.calories, protein: d.sums.totals.protein, entries: d.sums.count })),
  };

  // ---------------------------------------------------------------- cardio
  const cardioIn = input.cardio.filter((c) => !c.deletedAt && inRange(c.dateKey, range));
  const minutes = cardioIn.reduce((s, c) => s + c.durationMin, 0);
  const weeksElapsed = daysElapsed / 7;
  const cardio = {
    minutes,
    sessions: cardioIn.length,
    byType: minutesByType(cardioIn),
    perWeek: weeksElapsed >= 1 ? minutes / weeksElapsed : daysElapsed > 0 && daysInPeriod <= 7 ? minutes : null,
    prevMinutes: input.cardio.filter((c) => !c.deletedAt && inRange(c.dateKey, prev)).reduce((s, c) => s + c.durationMin, 0),
  };

  const recovery = checkInAverages(input.checkins, range);

  const report: Report = {
    range, elapsed, daysInPeriod, daysElapsed, isCurrent,
    training, strength: { changes, noData }, volume, bodyweight, nutrition, cardio, recovery, observations: [],
  };
  report.observations = observe(report, { guide, targets: input.targets ?? null, phase: input.phase ?? null, unit: input.weightUnit ?? "kg" });
  return report;
}

/** Deterministic, data-backed notes. Each rule only fires when its data exists. */
export function observe(r: Report, opts: { guide: number; targets: NutritionTargets | null; phase: "cut" | "maintain" | "gain" | null; unit?: WeightUnit }): Observation[] {
  const out: Observation[] = [];
  const unit = opts.unit ?? "kg";
  const w = (kg: number, d = 1) => `${fmt(kgTo(kg, unit), d)} ${unit}`;
  const periodWord = r.daysInPeriod <= 7 ? "this week" : "this period";

  // Bodyweight rate
  const rate = r.bodyweight.rate;
  if (rate) {
    const pct = rate.pctPerWeek;
    const desc = `${pct < 0 ? "fell" : "rose"} ${fmt(Math.abs(pct), 2)}%/week (${w(Math.abs(rate.kgPerWeek), 2)}/week, weekly averages)`;
    if (pct < -opts.guide) out.push({ tone: "warn", text: `Weight ${desc} — faster than the ~${fmt(opts.guide)}% guide. Fast loss is one of your deload triggers.` });
    else if (pct < 0) out.push({ tone: opts.phase === "gain" ? "warn" : "good", text: `Weight ${desc}${opts.phase === "cut" ? ` — within the ~${fmt(opts.guide)}% guide` : ""}.` });
    else if (pct > 0) out.push({ tone: opts.phase === "cut" ? "warn" : "info", text: `Weight ${desc}${opts.phase === "cut" ? " while on a cut" : ""}.` });
    else out.push({ tone: "info", text: "Weekly average weight did not change." });
  }
  if (r.daysInPeriod <= 7 && r.bodyweight.days > 0 && r.bodyweight.days < 3 && !r.isCurrent) {
    out.push({ tone: "info", text: `${r.bodyweight.days} weigh-in day${r.bodyweight.days === 1 ? "" : "s"} ${periodWord}; 3–4 mornings give a steadier weekly average.` });
  }

  // Training consistency
  if (r.training.plannedSoFar > 0) {
    const { liftingDays, plannedSoFar } = r.training;
    if (liftingDays >= plannedSoFar) out.push({ tone: "good", text: `${liftingDays} of ${plannedSoFar} planned lifting days completed${r.isCurrent ? " so far" : ""}.` });
    else out.push({ tone: liftingDays / plannedSoFar < 0.67 ? "warn" : "info", text: `${liftingDays} of ${plannedSoFar} planned lifting days completed${r.isCurrent ? " so far" : ""}.` });
  }
  if (r.training.abandoned > 0) out.push({ tone: "info", text: `${r.training.abandoned} session${r.training.abandoned === 1 ? " was" : "s were"} abandoned.` });

  // Strength
  const comparable = r.strength.changes.filter((c) => c.sessions >= 2);
  const up = comparable.filter((c) => c.change > 0);
  const down = comparable.filter((c) => c.change < 0);
  for (const c of up) out.push({ tone: "good", text: `${c.name}: top-set e1RM up ${w(c.change)}${c.changePct !== null ? ` (+${fmt(c.changePct)}%)` : ""} across ${c.sessions} sessions.` });
  for (const c of down) out.push({ tone: "warn", text: `${c.name}: top-set e1RM down ${w(Math.abs(c.change))}${c.changePct !== null ? ` (−${fmt(Math.abs(c.changePct))}%)` : ""} across ${c.sessions} sessions.` });
  if (rate && rate.pctPerWeek < -opts.guide && down.length >= 2) {
    out.push({ tone: "warn", text: `Fast weight loss together with falling e1RM on ${down.length} main lifts — check the deload rule.` });
  }

  // Volume
  if (!r.isCurrent && r.volume.changePct !== null && Math.abs(r.volume.changePct) >= 10) {
    out.push({ tone: "info", text: `Training volume ${r.volume.changePct > 0 ? "up" : "down"} ${fmt(Math.abs(r.volume.changePct), 0)}% vs the previous period.` });
  }

  // Nutrition
  if (r.daysElapsed > 0) {
    const logged = r.nutrition.daysLogged;
    if (logged === 0) out.push({ tone: "info", text: `No food logged ${periodWord}.` });
    else if (r.nutrition.completeness < 0.7) out.push({ tone: "info", text: `Food logged on ${logged} of ${r.daysElapsed} days; nutrition averages cover logged days only.` });
    const t = opts.targets;
    const avgP = r.nutrition.avgPerLoggedDay.protein;
    if (t?.protein && avgP !== null && avgP < t.protein * 0.9) {
      out.push({ tone: "warn", text: `Average protein ${fmt(avgP, 0)} g on logged days, below the ${fmt(t.protein, 0)} g target.` });
    }
    const avgC = r.nutrition.avgPerLoggedDay.calories;
    if (t?.calories && avgC !== null && Math.abs(avgC - t.calories) > t.calories * 0.1) {
      out.push({ tone: "info", text: `Average ${fmt(avgC, 0)} kcal on logged days vs the ${fmt(t.calories, 0)} kcal target.` });
    }
    if (r.nutrition.unknown.calories > 0) out.push({ tone: "info", text: `${r.nutrition.unknown.calories} food entr${r.nutrition.unknown.calories === 1 ? "y has" : "ies have"} no calorie value, so calorie totals are partial.` });
  }

  // Cardio (typical 3-5 h/week)
  if (r.cardio.perWeek !== null && !r.isCurrent) {
    const h = r.cardio.perWeek / 60;
    if (r.cardio.minutes === 0) out.push({ tone: "info", text: `No cardio logged ${periodWord}.` });
    else if (h < 3) out.push({ tone: "info", text: `Cardio averaged ${fmt(r1(h))} h/week, under your usual 3–5 h.` });
    else if (h > 5) out.push({ tone: "info", text: `Cardio averaged ${fmt(r1(h))} h/week, above your usual 3–5 h.` });
  }

  // Recovery
  const rv = r.recovery.values;
  if (rv.sleepHours !== null && rv.sleepHours < 7) out.push({ tone: "warn", text: `Average sleep ${fmt(rv.sleepHours)} h over ${r.recovery.counts.sleepHours} check-in${r.recovery.counts.sleepHours === 1 ? "" : "s"}.` });
  if (rv.readiness !== null && rv.readiness <= 2.5) out.push({ tone: "warn", text: `Average readiness ${fmt(rv.readiness)}/5.` });
  if (rv.soreness !== null && rv.soreness >= 4) out.push({ tone: "warn", text: `Average soreness ${fmt(rv.soreness)}/5.` });

  return out;
}
