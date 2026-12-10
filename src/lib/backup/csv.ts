/**
 * CSV exports (spreadsheet-friendly, soft-deleted rows excluded). Values are in
 * storage units (kg, cm, km, kcal, g); headers say so. Unknown values are empty
 * cells, never 0.
 */
import { getDb } from "../db";
import { entryNutrients } from "../food/totals";

type Cell = string | number | boolean | null | undefined;

function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : "";
  if (typeof v === "boolean") return v ? "yes" : "no";
  // Spreadsheet formula injection guard.
  let s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: Cell[][]): string {
  return [headers, ...rows].map((r) => r.map((c) => cell(c)).join(",")).join("\r\n") + "\r\n";
}

export type CsvKind = "sets" | "food" | "bodyweight" | "measurements" | "cardio" | "checkins" | "health";

export const CSV_KINDS: { kind: CsvKind; label: string; file: string }[] = [
  { kind: "sets", label: "Workout sets", file: "dusk-sets.csv" },
  { kind: "food", label: "Food log", file: "dusk-food.csv" },
  { kind: "bodyweight", label: "Bodyweight", file: "dusk-bodyweight.csv" },
  { kind: "measurements", label: "Measurements", file: "dusk-measurements.csv" },
  { kind: "cardio", label: "Cardio", file: "dusk-cardio.csv" },
  { kind: "checkins", label: "Check-ins", file: "dusk-checkins.csv" },
  { kind: "health", label: "Apple Health (daily)", file: "dusk-health.csv" },
];

const byDate = <T extends { dateKey: string }>(a: T, b: T) => a.dateKey.localeCompare(b.dateKey);

export async function csvSets(): Promise<string> {
  const db = getDb();
  const [sets, sessions, exercises] = await Promise.all([db.sets.toArray(), db.sessions.toArray(), db.exercises.toArray()]);
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const nameById = new Map(exercises.map((e) => [e.id, e.name]));
  const rows = sets
    .filter((s) => !s.deletedAt && !sessionById.get(s.sessionId)?.deletedAt)
    .map((s) => ({ s, session: sessionById.get(s.sessionId) }))
    .sort((a, b) =>
      (a.session?.dateKey ?? "").localeCompare(b.session?.dateKey ?? "") ||
      (a.session?.startedAt ?? "").localeCompare(b.session?.startedAt ?? "") ||
      a.s.workoutExerciseId.localeCompare(b.s.workoutExerciseId) ||
      a.s.order - b.s.order,
    )
    .map(({ s, session }) => [
      session?.dateKey ?? "",
      session?.name ?? "",
      nameById.get(s.exerciseId) ?? s.exerciseId,
      s.order + 1,
      s.kind,
      s.weight,
      s.reps,
      s.rir,
      s.targetWeight,
      s.targetRepMin,
      s.targetRepMax,
      s.completedAt ?? "",
      s.isPr,
      s.metrics?.rpe,
      s.metrics?.durationSec,
      s.metrics?.distanceKm,
      s.metrics?.sourceType ?? "",
      session?.metrics?.sourceApp ?? "",
    ]);
  return toCsv(
    ["date", "session", "exercise", "set", "kind", "weight_kg", "reps", "rir", "target_weight_kg", "target_rep_min", "target_rep_max", "completed_at", "pr", "rpe", "duration_sec", "distance_km", "source_set_type", "source"],
    rows,
  );
}

export async function csvFood(): Promise<string> {
  const entries = (await getDb().foodEntries.toArray()).filter((e) => !e.deletedAt);
  entries.sort((a, b) => byDate(a, b) || a.loggedAt.localeCompare(b.loggedAt));
  const rows = entries.map((e) => {
    const n = entryNutrients(e);
    return [
      e.dateKey, e.loggedAt, e.group ?? "", e.snapshot.name, e.snapshot.brand ?? "", e.quantity, e.unit,
      n.calories, n.protein, n.carbs, n.fat, n.fiber, e.foodId ? "food" : "quick add",
    ];
  });
  return toCsv(["date", "logged_at", "group", "food", "brand", "quantity", "unit", "kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "source"], rows);
}

export async function csvBodyweight(): Promise<string> {
  const list = (await getDb().bodyweights.toArray()).filter((r) => !r.deletedAt);
  list.sort((a, b) => byDate(a, b) || a.measuredAt.localeCompare(b.measuredAt));
  return toCsv(["date", "measured_at", "weight_kg", "note"], list.map((r) => [r.dateKey, r.measuredAt, r.weightKg, r.note]));
}

export async function csvMeasurements(): Promise<string> {
  const list = (await getDb().measurements.toArray()).filter((r) => !r.deletedAt);
  list.sort((a, b) => byDate(a, b) || a.site.localeCompare(b.site));
  return toCsv(["date", "measured_at", "site", "value_cm", "note"], list.map((r) => [r.dateKey, r.measuredAt, r.site, r.valueCm, r.note]));
}

export async function csvCardio(): Promise<string> {
  const list = (await getDb().cardio.toArray()).filter((r) => !r.deletedAt);
  list.sort(byDate);
  return toCsv(
    [
      "date", "started_at", "type", "duration_min", "distance_km", "incline_pct", "resistance", "speed_kmh", "avg_hr", "notes",
      "max_hr", "active_kcal", "effort_0_21", "source",
    ],
    list.map((r) => [
      r.dateKey, r.startedAt ?? "", r.type, r.durationMin, r.distanceKm, r.inclinePct, r.resistance, r.speedKmh, r.avgHr, r.notes,
      r.metrics?.maxHr, r.metrics?.activeKcal, r.metrics?.effort, r.metrics?.sourceApp ?? "",
    ]),
  );
}

export async function csvCheckins(): Promise<string> {
  const list = (await getDb().checkins.toArray()).filter((r) => !r.deletedAt);
  list.sort(byDate);
  return toCsv(
    ["date", "sleep_hours", "sleep_quality_1_5", "energy_1_5", "soreness_1_5", "readiness_1_5", "notes"],
    list.map((r) => [r.dateKey, r.sleepHours, r.sleepQuality, r.energy, r.soreness, r.readiness, r.notes]),
  );
}

export async function csvHealth(): Promise<string> {
  const list = (await getDb().healthDaily.toArray()).filter((r) => !r.deletedAt);
  list.sort(byDate);
  return toCsv(
    ["date", "steps", "active_kcal", "walking_km", "flights", "resting_hr_bpm", "hrv_ms", "vo2max", "body_fat_pct", "sleep_min", "source"],
    list.map((r) => [r.dateKey, r.steps, r.activeKcal, r.walkingKm, r.flights, r.restingHr, r.hrvMs, r.vo2max, r.bodyFatPct, r.sleepMin, r.source]),
  );
}

export function buildCsv(kind: CsvKind): Promise<string> {
  switch (kind) {
    case "sets": return csvSets();
    case "food": return csvFood();
    case "bodyweight": return csvBodyweight();
    case "measurements": return csvMeasurements();
    case "cardio": return csvCardio();
    case "checkins": return csvCheckins();
    case "health": return csvHealth();
  }
}
