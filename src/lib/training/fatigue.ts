import { addDays } from "@/lib/time";
import type { DateKey } from "@/lib/types";
import { topSetOf, type ExercisePerformance } from "./progression";

/**
 * Early-deload check (pure). Flags when >= 2 of these signals persist for 2 consecutive weeks:
 *  1. reps     declining top-set reps at the same load on 2+ main lifts
 *  2. effort   RIR falling at the same load and reps (effort rising) on 2+ main lifts
 *  3. recovery poor sleep or energy: weekly average energy or sleep quality <= 2 (needs 2+ check-ins)
 *  4. weight   bodyweight loss > ~1% per week (weekly averages)
 * Computed only from real data. A signal without data for a week is `null`, never false.
 * Weeks are rolling 7-day windows ending today: "this week" = today-6..today, "last week" = the 7 days before.
 */

export type SignalKey = "reps" | "effort" | "recovery" | "weight";
export type WeekValue = boolean | null;

export interface FatigueSignal {
  key: SignalKey;
  label: string;
  /** [last week, this week] */
  weeks: [WeekValue, WeekValue];
  detail: string;
}

export interface FatigueReport {
  status: "insufficient" | "clear" | "watch" | "warning";
  message: string;
  signals: FatigueSignal[];
  persistent: SignalKey[];
}

export interface FatigueInput {
  today: DateKey;
  /** Main lifts only, each newest first. */
  mainLifts: { exerciseId: string; name: string; history: ExercisePerformance[] }[];
  checkins: { dateKey: DateKey; energy: number | null; sleepQuality: number | null }[];
  bodyweights: { dateKey: DateKey; weightKg: number }[];
}

const inRange = (k: DateKey, from: DateKey, to: DateKey) => k >= from && k <= to;

interface Compare { name: string; repsDown: boolean; effortUp: boolean | null }

function liftComparisons(lifts: FatigueInput["mainLifts"], from: DateKey, to: DateKey): Compare[] {
  const out: Compare[] = [];
  for (const lift of lifts) {
    const hist = lift.history.filter((p) => !p.isDeload);
    const idx = hist.findIndex((p) => inRange(p.dateKey, from, to) && topSetOf(p));
    if (idx < 0) continue;
    const cur = topSetOf(hist[idx])!;
    const prevPerf = hist.slice(idx + 1).find((p) => { const t = topSetOf(p); return t && t.weight === cur.weight; });
    if (!prevPerf) continue;
    const prev = topSetOf(prevPerf)!;
    const repsDown = (cur.reps ?? 0) < (prev.reps ?? 0);
    const effortUp = cur.rir === null || prev.rir === null ? null : (cur.reps ?? 0) <= (prev.reps ?? 0) && cur.rir < prev.rir;
    out.push({ name: lift.name, repsDown, effortUp });
  }
  return out;
}

function weekWindow(today: DateKey, w: 0 | 1): [DateKey, DateKey] {
  // w = 1: this week, w = 0: last week
  const end = addDays(today, w === 1 ? 0 : -7);
  return [addDays(end, -6), end];
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function checkEarlyDeload(input: FatigueInput): FatigueReport {
  const weeks = [weekWindow(input.today, 0), weekWindow(input.today, 1)] as const;

  const reps: WeekValue[] = [];
  const effort: WeekValue[] = [];
  const recovery: WeekValue[] = [];
  const weight: WeekValue[] = [];
  const details: Record<SignalKey, string[]> = { reps: [], effort: [], recovery: [], weight: [] };

  weeks.forEach(([from, to], wi) => {
    const tag = wi === 1 ? "this week" : "last week";
    const cmp = liftComparisons(input.mainLifts, from, to);
    if (cmp.length >= 2) {
      const down = cmp.filter((c) => c.repsDown);
      reps.push(down.length >= 2);
      if (down.length) details.reps.push(`${tag}: fewer reps at the same load on ${down.map((c) => c.name).join(", ")}`);
    } else reps.push(null);

    const withRir = cmp.filter((c) => c.effortUp !== null);
    if (withRir.length >= 2) {
      const up = withRir.filter((c) => c.effortUp);
      effort.push(up.length >= 2);
      if (up.length) details.effort.push(`${tag}: lower RIR at the same load on ${up.map((c) => c.name).join(", ")}`);
    } else effort.push(null);

    const ci = input.checkins.filter((c) => inRange(c.dateKey, from, to));
    const en = ci.map((c) => c.energy).filter((x): x is number => x !== null);
    const sq = ci.map((c) => c.sleepQuality).filter((x): x is number => x !== null);
    if (en.length >= 2 || sq.length >= 2) {
      const lowE = en.length >= 2 && avg(en) <= 2;
      const lowS = sq.length >= 2 && avg(sq) <= 2;
      recovery.push(lowE || lowS);
      if (lowE || lowS) details.recovery.push(`${tag}: average ${lowE ? `energy ${avg(en).toFixed(1)}` : ""}${lowE && lowS ? ", " : ""}${lowS ? `sleep ${avg(sq).toFixed(1)}` : ""} / 5`);
    } else recovery.push(null);

    const bw = input.bodyweights.filter((b) => inRange(b.dateKey, from, to)).map((b) => b.weightKg);
    const prevBw = input.bodyweights.filter((b) => inRange(b.dateKey, addDays(from, -7), addDays(to, -7))).map((b) => b.weightKg);
    if (bw.length && prevBw.length) {
      const loss = ((avg(prevBw) - avg(bw)) / avg(prevBw)) * 100;
      weight.push(loss > 1);
      if (loss > 1) details.weight.push(`${tag}: −${loss.toFixed(1)}% vs the week before`);
    } else weight.push(null);
  });

  const signals: FatigueSignal[] = [
    { key: "reps", label: "Falling top-set reps", weeks: [reps[0], reps[1]], detail: details.reps.join("; ") },
    { key: "effort", label: "Rising effort (lower RIR)", weeks: [effort[0], effort[1]], detail: details.effort.join("; ") },
    { key: "recovery", label: "Poor sleep or energy", weeks: [recovery[0], recovery[1]], detail: details.recovery.join("; ") },
    { key: "weight", label: "Weight loss over 1%/week", weeks: [weight[0], weight[1]], detail: details.weight.join("; ") },
  ];
  const persistent = signals.filter((s) => s.weeks[0] === true && s.weeks[1] === true).map((s) => s.key);
  const measurable = signals.filter((s) => s.weeks[0] !== null && s.weeks[1] !== null).length;
  const thisWeek = signals.filter((s) => s.weeks[1] === true).length;

  if (persistent.length >= 2) {
    return { status: "warning", persistent, signals, message: `Consider deloading early: ${persistent.length} warning signs have held for 2 weeks running.` };
  }
  if (measurable < 2) {
    return { status: "insufficient", persistent, signals, message: "Not enough data yet. Log workouts with RIR, check-ins and weigh-ins for two weeks." };
  }
  if (thisWeek >= 2) {
    return { status: "watch", persistent, signals, message: `${thisWeek} warning signs this week. If they hold next week, deload early.` };
  }
  return { status: "clear", persistent, signals, message: "No early-deload signs." };
}
