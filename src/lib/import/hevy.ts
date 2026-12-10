import { getDb } from "@/lib/db";
import { repo, type NewRecord } from "@/lib/repo";
import { dateKeyOf } from "@/lib/time";
import type {
  DateKey, Exercise, ID, ISODate, SessionMetrics, SetKind, SetMetrics, TableName, WorkoutSession, WorkoutSet,
} from "@/lib/types";
import { KG_PER_LB } from "@/lib/units";
import { createExerciseMatcher, customExerciseFromName } from "./match-exercise";
import type { ImportPlan, ImportPreview } from "./types";

/**
 * Hevy workout history importer.
 *
 * Input: the CSV from Hevy → Profile → Settings → Export & Import Data → Export workouts.
 * One row per set; columns are found by header name (order may vary):
 *   title, start_time, end_time, description, exercise_title, superset_id, exercise_notes,
 *   set_index, set_type, weight_kg | weight_lbs, reps, distance_km | distance_miles,
 *   duration_seconds, rpe
 *
 * Rules:
 *  - A workout is the rows sharing start_time + title. Its externalId is `hevy:${start_time}|${title}`;
 *    a workout whose externalId is already on a live session is skipped (duplicates).
 *  - Times are wall-clock times in the phone's timezone (`opts.timeZone`, default the Dusk setting,
 *    else the device's). ISO strings with an offset are taken as written.
 *  - Storage units: kg and km. Empty cells are null, never 0.
 *  - set_type: normal -> working, warmup -> warmup, dropset -> backoff, failure -> working with RIR 0.
 *    The raw type is kept in set.metrics.sourceType. RPE -> metrics.rpe and RIR = 10 - RPE.
 *  - A live Apple Health session with no sets whose time overlaps a Hevy workout is filled with that
 *    workout (counted as `merged`): its heart-rate metrics stay, name/notes/sets come from Hevy.
 *  - Every workout is written in one repo.batch transaction (all or nothing; outbox queued).
 */

// ------------------------------------------------------------------ CSV (RFC 4180)

/** Parse CSV text into rows of cells. Handles quoted cells with commas, newlines and "" escapes, CRLF and a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  for (; i < n; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  // Drop blank lines.
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

// ------------------------------------------------------------------ dates

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Offset (ms) of `tz` from UTC at an instant. */
function tzOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Wall-clock time in a timezone -> UTC ms (DST-safe: re-checks the offset at the result). */
export function zonedWallTimeToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let t = guess - tzOffsetMs(guess, tz);
  const off2 = tzOffsetMs(t, tz);
  t = guess - off2;
  return t;
}

/**
 * Parse a Hevy timestamp to an ISO UTC string, or null.
 * Accepts "10 Dec 2024, 18:30", "Dec 10, 2024, 6:30 PM", "2024-12-10 18:30:00",
 * "2024-12-10T18:30:00" (wall time in `tz`) and ISO with Z / offset (absolute).
 */
export function parseHevyDate(raw: string, tz: string): ISODate | null {
  const s = raw.trim();
  if (!s) return null;
  const valid = (y: number, mo: number, d: number, h: number, mi: number, sec: number) =>
    y >= 1970 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h >= 0 && h <= 23 && mi >= 0 && mi <= 59 && sec >= 0 && sec <= 60;
  const out = (y: number, mo: number, d: number, h: number, mi: number, sec: number) =>
    valid(y, mo, d, h, mi, sec) ? new Date(zonedWallTimeToUtc(y, mo, d, h, mi, sec, tz)).toISOString() : null;
  const to24 = (h: number, ampm: string | undefined) => {
    if (!ampm) return h;
    const pm = ampm.toLowerCase() === "pm";
    if (h === 12) return pm ? 12 : 0;
    return pm ? h + 12 : h;
  };

  // ISO / SQL style.
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (m) {
    const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
    if (m[7]) {
      const t = Date.parse(s.replace(" ", "T"));
      return Number.isNaN(t) ? null : new Date(t).toISOString();
    }
    return out(y, mo, d, h, mi, sec);
  }
  // "10 Dec 2024, 18:30" (Hevy's format), optional seconds / am-pm.
  m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(s);
  if (m) {
    const mo = MONTHS[m[2].slice(0, m[2].toLowerCase().startsWith("sept") ? 4 : 3).toLowerCase()];
    if (!mo) return null;
    return out(Number(m[3]), mo, Number(m[1]), to24(Number(m[4]), m[7]), Number(m[5]), Number(m[6] ?? 0));
  }
  // "Dec 10, 2024, 6:30 PM"
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(s);
  if (m) {
    const mo = MONTHS[m[1].slice(0, m[1].toLowerCase().startsWith("sept") ? 4 : 3).toLowerCase()];
    if (!mo) return null;
    return out(Number(m[3]), mo, Number(m[2]), to24(Number(m[4]), m[7]), Number(m[5]), Number(m[6] ?? 0));
  }
  return null;
}

// ------------------------------------------------------------------ rows -> workouts

export interface HevySet {
  setIndex: number | null;
  kind: SetKind;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  metrics: SetMetrics;
}

export interface HevyExercise {
  title: string;
  notes: string;
  sets: HevySet[];
}

export interface HevyWorkout {
  externalId: string;
  title: string;
  description: string;
  startedAt: ISODate;
  endedAt: ISODate;
  dateKey: DateKey;
  exercises: HevyExercise[];
}

const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Size caps for the synced metrics jsonb columns (migration 0006: sessions.metrics <= 8000 bytes,
 * sets.metrics <= 2000 bytes). The full description stays in session.notes; metrics keep a copy
 * clipped to a length whose UTF-8 size (<= 4 bytes per code point) cannot break the cap.
 */
export const METRICS_DESCRIPTION_MAX = 1500;
const SET_TEXT_MAX = 64;

/** Clip to at most `max` code points (never splits a surrogate pair). */
export function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max - 1).join("").trimEnd() + "…";
}

function setKindOf(type: string): { kind: SetKind; failure: boolean } {
  switch (type.trim().toLowerCase()) {
    case "warmup":
    case "warm_up":
    case "warm-up":
      return { kind: "warmup", failure: false };
    case "dropset":
    case "drop_set":
    case "drop":
      return { kind: "backoff", failure: false };
    case "failure":
      return { kind: "working", failure: true };
    default:
      return { kind: "working", failure: false };
  }
}

/** Parse a Hevy export into workouts. Pure (no database). Throws when the file is not a Hevy export. */
export function parseHevyCsv(csvText: string, timeZone: string): { workouts: HevyWorkout[]; warnings: string[] } {
  const rows = parseCsv(csvText);
  const warnings: string[] = [];
  if (rows.length === 0) throw new Error("The file is empty.");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const need = ["title", "start_time", "exercise_title"];
  const missing = need.filter((h) => col(h) < 0);
  if (missing.length) throw new Error(`This does not look like a Hevy workout export (missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}).`);

  const C = {
    title: col("title"), start: col("start_time"), end: col("end_time"), description: col("description"),
    exercise: col("exercise_title"), superset: col("superset_id"), exNotes: col("exercise_notes"),
    setIndex: col("set_index"), setType: col("set_type"), kg: col("weight_kg"), lbs: col("weight_lbs"),
    reps: col("reps"), km: col("distance_km"), miles: col("distance_miles"), duration: col("duration_seconds"), rpe: col("rpe"),
  };
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "") : "");

  const byKey = new Map<string, HevyWorkout>();
  const lastExerciseOf = new Map<string, { title: string; seen: Set<number> }>();
  let badDates = 0;

  for (let ri = 1; ri < rows.length; ri++) {
    const r = rows[ri];
    const title = cell(r, C.title).trim();
    const startRaw = cell(r, C.start).trim();
    const exTitle = cell(r, C.exercise).trim();
    if (!startRaw && !title && !exTitle) continue;
    // Title clipped so the id stays small inside the size-capped metrics column; still deterministic.
    const externalId = `hevy:${startRaw}|${clip(title, 200)}`;

    let w = byKey.get(externalId);
    if (!w) {
      const startedAt = parseHevyDate(startRaw, timeZone);
      if (!startedAt) { badDates++; continue; }
      const endParsed = parseHevyDate(cell(r, C.end), timeZone);
      const endedAt = endParsed && endParsed >= startedAt ? endParsed : startedAt;
      w = {
        externalId, title: title || "Hevy workout", description: cell(r, C.description).trim(),
        startedAt, endedAt, dateKey: dateKeyOf(startedAt, timeZone), exercises: [],
      };
      byKey.set(externalId, w);
    }
    if (!exTitle) continue;

    // Rows of one exercise are contiguous in Hevy; a new block starts when the title changes
    // or a set_index repeats (the same exercise added twice in a row).
    const setIndex = num(cell(r, C.setIndex));
    let ex = w.exercises.at(-1);
    let block = lastExerciseOf.get(externalId);
    if (!ex || !block || block.title !== exTitle || (setIndex !== null && block.seen.has(setIndex))) {
      ex = { title: exTitle, notes: cell(r, C.exNotes).trim(), sets: [] };
      w.exercises.push(ex);
      block = { title: exTitle, seen: new Set() };
      lastExerciseOf.set(externalId, block);
    }
    if (setIndex !== null) block.seen.add(setIndex);

    const rawType = cell(r, C.setType).trim();
    const { kind, failure } = setKindOf(rawType);
    const kg = num(cell(r, C.kg));
    const lbs = num(cell(r, C.lbs));
    const weightKg = kg !== null ? kg : lbs !== null ? r6(lbs * KG_PER_LB) : null;
    const km = num(cell(r, C.km));
    const miles = num(cell(r, C.miles));
    const distanceKm = km !== null ? km : miles !== null ? r6(miles * 1.609344) : null;
    const durationSec = num(cell(r, C.duration));
    const rpe = num(cell(r, C.rpe));
    const rir = failure ? 0 : rpe !== null ? Math.max(0, r6(10 - rpe)) : null;

    const metrics: SetMetrics = { sourceType: clip(rawType || "normal", SET_TEXT_MAX) };
    if (rpe !== null) metrics.rpe = rpe;
    if (durationSec !== null) metrics.durationSec = durationSec;
    if (distanceKm !== null) metrics.distanceKm = distanceKm;
    const superset = cell(r, C.superset).trim();
    if (superset) metrics.supersetId = clip(superset, SET_TEXT_MAX);

    ex.sets.push({ setIndex, kind, weightKg, reps: num(cell(r, C.reps)), rir, metrics });
  }

  for (const w of byKey.values()) {
    for (const ex of w.exercises) {
      ex.sets = ex.sets
        .map((s, i) => ({ s, i }))
        .sort((a, b) => (a.s.setIndex ?? a.i) - (b.s.setIndex ?? b.i) || a.i - b.i)
        .map((x) => x.s);
    }
  }
  if (badDates) warnings.push(`${badDates} row${badDates === 1 ? "" : "s"} skipped: the start time could not be read.`);
  const workouts = [...byKey.values()].sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));
  return { workouts, warnings };
}

// ------------------------------------------------------------------ planning against the database

type Action =
  | { type: "duplicate"; w: HevyWorkout }
  | { type: "create"; w: HevyWorkout }
  | { type: "merge"; w: HevyWorkout; sessionId: ID };

const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => {
  const as = Date.parse(aStart), ae = Date.parse(aEnd), bs = Date.parse(bStart), be = Date.parse(bEnd);
  return as <= be && bs <= ae;
};

async function decide(workouts: HevyWorkout[]): Promise<{ actions: Action[]; newExerciseNames: string[]; match: (name: string) => Exercise | null }> {
  const db = getDb();
  const sessions = (await db.sessions.toArray()).filter((s) => !s.deletedAt);
  const known = new Set(
    sessions.flatMap((s) => [s.metrics?.externalId, ...(s.metrics?.externalIds ?? [])]).filter((x): x is string => !!x),
  );
  const healthEmpty: WorkoutSession[] = [];
  for (const s of sessions) {
    if (s.metrics?.source !== "apple_health" || !s.startedAt) continue;
    const sets = await db.sets.where("sessionId").equals(s.id).filter((x) => !x.deletedAt).count();
    if (sets === 0) healthEmpty.push(s);
  }
  const claimed = new Set<ID>();
  const actions: Action[] = [];
  const seen = new Set<string>();
  for (const w of workouts) {
    if (known.has(w.externalId) || seen.has(w.externalId)) { actions.push({ type: "duplicate", w }); continue; }
    seen.add(w.externalId);
    const target = healthEmpty.find((s) => !claimed.has(s.id) && overlaps(s.startedAt!, s.endedAt ?? s.startedAt!, w.startedAt, w.endedAt));
    if (target) { claimed.add(target.id); actions.push({ type: "merge", w, sessionId: target.id }); }
    else actions.push({ type: "create", w });
  }

  const exercises = await db.exercises.toArray();
  const match = createExerciseMatcher(exercises);
  const newNames = new Map<string, string>();
  for (const a of actions) {
    if (a.type === "duplicate") continue;
    for (const ex of a.w.exercises) if (!match(ex.title) && !newNames.has(ex.title.toLowerCase())) newNames.set(ex.title.toLowerCase(), ex.title);
  }
  return { actions, newExerciseNames: [...newNames.values()], match };
}

function previewOf(actions: Action[], newExercises: string[], warnings: string[]): ImportPreview {
  const live = actions.filter((a) => a.type !== "duplicate");
  const keys = live.map((a) => a.w.dateKey).sort();
  return {
    source: "hevy",
    workouts: actions.filter((a) => a.type === "create").length,
    merged: actions.filter((a) => a.type === "merge").length,
    sets: live.reduce((n, a) => n + a.w.exercises.reduce((m, e) => m + e.sets.length, 0), 0),
    newExercises,
    cardio: 0,
    bodyweights: 0,
    duplicates: actions.filter((a) => a.type === "duplicate").length,
    dateRange: keys.length ? { from: keys[0], to: keys[keys.length - 1] } : null,
    warnings: [...warnings],
  };
}

// ------------------------------------------------------------------ writing

const TABLES: TableName[] = ["sessions", "sessionExercises", "sets", "exercises"];

async function defaultTimeZone(): Promise<string> {
  try {
    const s = await getDb().settings.get("settings");
    if (s?.timezone) return s.timezone;
  } catch {
    // No database (e.g. server render): fall through.
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

async function restSettings() {
  const s = await getDb().settings.get("settings");
  return s?.rest ?? { mainSec: 180, compoundSec: 120, isolationSec: 90 };
}

/** Write one workout (new session, or fill an Apple Health session). Runs inside a repo.batch. */
async function writeWorkout(
  a: Exclude<Action, { type: "duplicate" }>,
  resolveExercise: (title: string) => Promise<Exercise>,
  rest: { compoundSec: number; isolationSec: number },
  importedAt: ISODate,
) {
  const { w } = a;
  const totalSets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
  const distance = w.exercises.reduce((d, e) => d + e.sets.reduce((x, s) => x + (s.metrics.distanceKm ?? 0), 0), 0);
  let sessionId: ID;

  if (a.type === "merge") {
    const existing = (await getDb().sessions.get(a.sessionId))!;
    const prev = existing.metrics ?? {};
    const metrics: SessionMetrics = {
      ...prev,
      sourceApp: prev.sourceApp,
      externalId: w.externalId,
      // Keep every id (e.g. the Apple Health one) so both importers still recognise this session.
      externalIds: [...new Set([...(prev.externalIds ?? []), prev.externalId, w.externalId].filter((x): x is string => !!x))],
      description: w.description ? clip(w.description, METRICS_DESCRIPTION_MAX) : prev.description,
    };
    if (metrics.distanceKm === undefined && distance > 0) metrics.distanceKm = r6(distance);
    await repo.update("sessions", existing.id, {
      name: w.title,
      notes: w.description || existing.notes,
      metrics,
    });
    sessionId = existing.id;
  } else {
    const metrics: SessionMetrics = {
      source: "hevy", sourceApp: "Hevy", externalId: w.externalId, importedAt, description: clip(w.description, METRICS_DESCRIPTION_MAX),
    };
    if (distance > 0) metrics.distanceKm = r6(distance);
    const activeMs = Math.max(0, Date.parse(w.endedAt) - Date.parse(w.startedAt));
    const session: NewRecord<WorkoutSession> = {
      programId: null, programDayId: null, programDayOrder: null, name: w.title, dateKey: w.dateKey,
      programWeek: null, isCalibration: false, isDeload: false, status: "completed",
      startedAt: w.startedAt, endedAt: w.endedAt, activeMs, pausedMs: 0, interruptedMs: 0,
      segmentStartedAt: null, lastSeenAt: w.endedAt, currentExerciseId: null, restTimer: null,
      notes: w.description, safetyAck: false, stoppedForSafety: false, metrics,
    };
    sessionId = (await repo.create("sessions", session)).id;
  }

  // Sets are spread evenly across the workout (Hevy does not export per-set times).
  const t0 = Date.parse(w.startedAt);
  const span = Math.max(0, Date.parse(w.endedAt) - t0);
  let k = 0;
  for (let order = 0; order < w.exercises.length; order++) {
    const hx = w.exercises[order];
    const ex = await resolveExercise(hx.title);
    const we = await repo.create("sessionExercises", {
      sessionId, exerciseId: ex.id, programExerciseId: null, order, role: "accessory", prescription: null,
      notes: hx.notes, restSec: ex.category === "isolation" ? rest.isolationSec : rest.compoundSec,
    });
    for (let i = 0; i < hx.sets.length; i++) {
      const s = hx.sets[i];
      k++;
      const completedAt = new Date(t0 + Math.round((span * k) / Math.max(1, totalSets))).toISOString();
      const set: NewRecord<WorkoutSet> = {
        sessionId, workoutExerciseId: we.id, exerciseId: ex.id, order: i, kind: s.kind,
        targetWeight: null, targetRepMin: null, targetRepMax: null, targetRir: null,
        weight: s.weightKg, reps: s.reps, rir: s.rir, completedAt, isPr: false, metrics: { ...s.metrics },
      };
      await repo.create("sets", set);
    }
  }
}

// ------------------------------------------------------------------ public API

/**
 * Parse a Hevy CSV export and plan the import. Nothing is written until `apply()`.
 * Throws when the text is not a Hevy workout export.
 */
export async function planHevyImport(csvText: string, opts: { timeZone?: string } = {}): Promise<ImportPlan> {
  const tz = opts.timeZone ?? (await defaultTimeZone());
  const { workouts, warnings } = parseHevyCsv(csvText, tz);
  if (workouts.length === 0) warnings.push("No workouts found in this file.");
  const first = await decide(workouts);
  const preview = previewOf(first.actions, first.newExerciseNames, warnings);

  const apply = async (onProgress?: (fraction: number) => void): Promise<ImportPreview> => {
    // Re-decide against the database as it is now, so re-running (or a second tab) never duplicates.
    const { actions, newExerciseNames, match } = await decide(workouts);
    const result = previewOf(actions, newExerciseNames, warnings);
    const rest = await restSettings();
    const importedAt = new Date().toISOString();
    const created = new Map<string, Exercise>();
    const resolveExercise = async (title: string): Promise<Exercise> => {
      const hit = match(title) ?? created.get(title.toLowerCase());
      if (hit) return hit;
      const ex = await repo.create("exercises", customExerciseFromName(title));
      created.set(title.toLowerCase(), ex);
      return ex;
    };
    const todo = actions.filter((a): a is Exclude<Action, { type: "duplicate" }> => a.type !== "duplicate");
    onProgress?.(0);
    for (let i = 0; i < todo.length; i++) {
      await repo.batch(TABLES, () => writeWorkout(todo[i], resolveExercise, rest, importedAt));
      onProgress?.((i + 1) / todo.length);
    }
    if (todo.length === 0) onProgress?.(1);
    return result;
  };

  return { preview, apply };
}
