import { getDb } from "../db";
import { repo, type NewRecord } from "../repo";
import { getSettings } from "../settings";
import { dateKeyOf, DEFAULT_TZ } from "../time";
import type { BodyweightEntry, CardioEntry, DateKey, SessionMetrics, WorkoutSession } from "../types";
import { effortFromZones, hrZoneSeconds, resolveMaxHr } from "./health-effort";
import { attr, childTags, HealthXmlScanner, parseAttrs, parseHealthDate, streamHealthText } from "./health-scan";
import type { ImportPlan, ImportPreview } from "./types";

/**
 * Apple Health importer.
 *
 * Bevel has no export of its own, but it (and Apple Watch, Hevy, Strava ...) writes workouts to
 * Apple Health. The user exports Health (Health app > profile > Export All Health Data) and picks
 * export.zip (or the export.xml inside). We stream it (see health-scan.ts) and keep only:
 *  - <Workout> elements -> strength sessions (merged into an overlapping Dusk session when one exists)
 *    or cardio entries;
 *  - HeartRate records, buffered compactly and assigned to workout windows at the end (records come
 *    before workouts in the file) for avg/min/max HR, zone time and Dusk's effort score;
 *  - RestingHeartRate records (effort uses heart-rate reserve when known);
 *  - BodyMass records -> one bodyweight per day (latest that day).
 */

export interface HealthImportOptions {
  /** IANA zone for date keys; defaults to the user's settings timezone. */
  timeZone?: string;
  /** Parse progress 0-1 by bytes read. */
  onProgress?: (fraction: number) => void;
}

// ------------------------------------------------------------------ activity types

const P = "HKWorkoutActivityType";
const STRENGTH: Record<string, string> = {
  [`${P}TraditionalStrengthTraining`]: "Strength training",
  [`${P}FunctionalStrengthTraining`]: "Functional strength",
  [`${P}CoreTraining`]: "Core training",
};
const CARDIO: Record<string, CardioEntry["type"]> = {
  [`${P}Walking`]: "walk",
  [`${P}Running`]: "run",
  [`${P}Cycling`]: "bike",
  [`${P}Elliptical`]: "elliptical",
  [`${P}StairClimbing`]: "stair master",
  [`${P}Stairs`]: "stair master",
  [`${P}HighIntensityIntervalTraining`]: "intervals",
};

export function cardioTypeFor(activityType: string): CardioEntry["type"] {
  return CARDIO[activityType] ?? "other";
}
export const isStrengthType = (activityType: string) => activityType in STRENGTH;

/** "HKWorkoutActivityTypeMixedCardio" -> "Mixed cardio" */
function prettyActivity(activityType: string) {
  const raw = activityType.replace(/^HKWorkoutActivityType/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
  return raw ? raw[0] + raw.slice(1).toLowerCase() : "Workout";
}

// ------------------------------------------------------------------ units

function toKcal(v: number, unit: string | undefined): number {
  const u = (unit ?? "kcal").toLowerCase();
  if (u === "kj") return v * 0.239006;
  if (u === "cal" && unit === "cal") return v / 1000; // small calories
  return v; // kcal, Cal
}

function toKm(v: number, unit: string | undefined): number {
  switch ((unit ?? "km").toLowerCase()) {
    case "m": return v / 1000;
    case "mi": return v * 1.609344;
    case "yd": return v * 0.0009144;
    case "ft": return v * 0.0003048;
    case "cm": return v / 100_000;
    default: return v;
  }
}

function toKg(v: number, unit: string | null): number | null {
  switch ((unit ?? "kg").toLowerCase()) {
    case "kg": return v;
    case "lb": return v * 0.45359237;
    case "g": return v / 1000;
    case "st": return v * 6.35029318;
    case "oz": return v * 0.028349523125;
    default: return null;
  }
}

function toMinutes(v: number, unit: string | undefined): number {
  switch ((unit ?? "min").toLowerCase()) {
    case "s": case "sec": return v / 60;
    case "hr": case "h": return v * 60;
    default: return v;
  }
}

const num = (s: string | null | undefined) => {
  if (s == null || s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const round = (n: number | null | undefined, dp = 0) => (n == null || !Number.isFinite(n) ? undefined : Math.round(n * 10 ** dp) / 10 ** dp);

// ------------------------------------------------------------------ heart-rate buffer

/** Max HR samples kept (8 bytes each, ~80 MB). Beyond it the oldest half is dropped. */
export const HR_CAP = 10_000_000;

/** Samples packed as tsSec * 256 + bpm in one Float64Array (exact: ts < 2^32, bpm < 256). */
class HrBuffer {
  data = new Float64Array(1 << 16);
  n = 0;
  sorted = true;
  dropped = 0;
  private last = -Infinity;

  constructor(private cap = HR_CAP) {}

  add(tsSec: number, bpm: number) {
    if (!(tsSec > 0) || !(bpm >= 20 && bpm <= 250)) return;
    if (this.n >= this.cap) {
      // Keep the newer half: recent workouts matter most.
      const half = this.n >> 1;
      this.data.copyWithin(0, this.n - half, this.n);
      this.dropped += this.n - half;
      this.n = half;
    }
    if (this.n === this.data.length) {
      const next = new Float64Array(Math.min(this.cap, this.data.length * 2));
      next.set(this.data);
      this.data = next;
    }
    const v = Math.floor(tsSec) * 256 + Math.round(bpm);
    if (v < this.last) this.sorted = false;
    this.last = v;
    this.data[this.n++] = v;
  }

  /** Sorted timestamps (s) and bpm, split into two arrays. */
  finish(): { ts: Float64Array; bpm: Uint8Array } {
    const packed = this.data.subarray(0, this.n);
    if (!this.sorted) packed.sort();
    const ts = new Float64Array(this.n);
    const bpm = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const v = packed[i];
      const t = Math.floor(v / 256);
      ts[i] = t;
      bpm[i] = v - t * 256;
    }
    this.data = new Float64Array(0);
    return { ts, bpm };
  }
}

function lowerBound(a: Float64Array, x: number) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ------------------------------------------------------------------ parsed workout

interface Stat { average?: number; minimum?: number; maximum?: number; sum?: number; unit?: string }

export interface HealthWorkout {
  activityType: string;
  sourceName: string;
  startRaw: string;
  startMs: number;
  endMs: number;
  durationMin: number;
  avgHr?: number;
  maxHr?: number;
  minHr?: number;
  activeKcal?: number;
  basalKcal?: number;
  distanceKm?: number;
}

const DISTANCE_STATS = [
  "HKQuantityTypeIdentifierDistanceWalkingRunning",
  "HKQuantityTypeIdentifierDistanceCycling",
  "HKQuantityTypeIdentifierDistanceSwimming",
  "HKQuantityTypeIdentifierDistanceWheelchair",
  "HKQuantityTypeIdentifierDistanceDownhillSnowSports",
];

/** Parse one complete <Workout> element. Null if it has no usable times. */
export function parseWorkout(xml: string): HealthWorkout | null {
  const a = parseAttrs(xml);
  const activityType = a.workoutActivityType ?? "";
  const startMs = parseHealthDate(a.startDate);
  let endMs = parseHealthDate(a.endDate);
  if (!activityType || !Number.isFinite(startMs)) return null;
  const durAttr = num(a.duration);
  let durationMin = durAttr != null ? toMinutes(durAttr, a.durationUnit) : NaN;
  if (!Number.isFinite(endMs)) endMs = Number.isFinite(durationMin) ? startMs + durationMin * 60_000 : NaN;
  if (!Number.isFinite(endMs) || endMs < startMs) return null;
  if (!Number.isFinite(durationMin)) durationMin = (endMs - startMs) / 60_000;

  const stats = new Map<string, Stat>();
  for (const s of childTags(xml, "WorkoutStatistics")) {
    if (!s.type) continue;
    stats.set(s.type, {
      average: num(s.average) ?? undefined,
      minimum: num(s.minimum) ?? undefined,
      maximum: num(s.maximum) ?? undefined,
      sum: num(s.sum) ?? undefined,
      unit: s.unit,
    });
  }

  const w: HealthWorkout = {
    activityType,
    sourceName: a.sourceName ?? "Apple Health",
    startRaw: a.startDate,
    startMs,
    endMs,
    durationMin,
  };
  const hr = stats.get("HKQuantityTypeIdentifierHeartRate");
  if (hr) { w.avgHr = hr.average; w.maxHr = hr.maximum; w.minHr = hr.minimum; }
  const active = stats.get("HKQuantityTypeIdentifierActiveEnergyBurned");
  if (active?.sum != null) w.activeKcal = toKcal(active.sum, active.unit);
  else {
    const legacy = num(a.totalEnergyBurned);
    if (legacy != null) w.activeKcal = toKcal(legacy, a.totalEnergyBurnedUnit);
  }
  const basal = stats.get("HKQuantityTypeIdentifierBasalEnergyBurned");
  if (basal?.sum != null) w.basalKcal = toKcal(basal.sum, basal.unit);
  for (const t of DISTANCE_STATS) {
    const d = stats.get(t);
    if (d?.sum != null) { w.distanceKm = toKm(d.sum, d.unit); break; }
  }
  if (w.distanceKm == null) {
    const legacy = num(a.totalDistance);
    if (legacy != null && legacy > 0) w.distanceKm = toKm(legacy, a.totalDistanceUnit);
  }
  return w;
}

export const externalIdOf = (w: Pick<HealthWorkout, "activityType" | "startRaw">) => `health:${w.activityType}|${w.startRaw}`;

// ------------------------------------------------------------------ parse

interface BodyMass { ms: number; kg: number; source: string }

interface Parsed {
  workouts: HealthWorkout[];
  hr: { ts: Float64Array; bpm: Uint8Array };
  hrDropped: number;
  resting: { ms: number; bpm: number }[];
  bodyMass: BodyMass[];
  oversized: number;
  skippedDusk: number;
}

const isDusk = (source: string) => /^dusk\b/i.test(source.trim());

async function parseExport(file: Blob, onProgress?: (f: number) => void): Promise<Parsed> {
  const hr = new HrBuffer();
  const resting: Parsed["resting"] = [];
  const bodyMass: BodyMass[] = [];
  const workouts: HealthWorkout[] = [];
  let skippedDusk = 0;

  const scanner = new HealthXmlScanner({
    record(tag) {
      const type = attr(tag, "type");
      if (type === "HKQuantityTypeIdentifierHeartRate") {
        const ms = parseHealthDate(attr(tag, "startDate"));
        const v = num(attr(tag, "value"));
        if (v != null && Number.isFinite(ms)) hr.add(ms / 1000, v);
      } else if (type === "HKQuantityTypeIdentifierRestingHeartRate") {
        const ms = parseHealthDate(attr(tag, "startDate"));
        const v = num(attr(tag, "value"));
        if (v != null && v > 20 && v < 150 && Number.isFinite(ms)) resting.push({ ms, bpm: v });
      } else if (type === "HKQuantityTypeIdentifierBodyMass") {
        const a = parseAttrs(tag);
        const ms = parseHealthDate(a.startDate);
        const v = num(a.value);
        const kg = v == null ? null : toKg(v, a.unit ?? null);
        if (kg != null && kg > 20 && kg < 400 && Number.isFinite(ms)) {
          if (isDusk(a.sourceName ?? "")) return;
          bodyMass.push({ ms, kg, source: a.sourceName ?? "" });
        }
      }
    },
    workout(xml) {
      const w = parseWorkout(xml);
      if (!w) return;
      if (isDusk(w.sourceName)) { skippedDusk++; return; }
      workouts.push(w);
    },
  });

  await streamHealthText(file.stream(), file.size, (t) => scanner.push(t), onProgress);
  scanner.end();
  resting.sort((x, y) => x.ms - y.ms);
  return { workouts, hr: hr.finish(), hrDropped: hr.dropped, resting, bodyMass, oversized: scanner.oversized, skippedDusk };
}

// ------------------------------------------------------------------ metrics

function overlapFraction(a0: number, a1: number, b0: number, b1: number) {
  const ov = Math.min(a1, b1) - Math.max(a0, b0);
  const shorter = Math.min(a1 - a0, b1 - b0);
  if (ov <= 0) return 0;
  return shorter <= 0 ? 1 : ov / shorter;
}

/** Same workout? >= 50 % overlap of the shorter one, or starts within 15 minutes. */
export function sameWindow(a0: number, a1: number, b0: number, b1: number) {
  return overlapFraction(a0, a1, b0, b1) >= 0.5 || Math.abs(a0 - b0) <= 15 * 60_000;
}

function ageFrom(birthDate: string | null | undefined, now = Date.now()): number | null {
  if (!birthDate) return null;
  const b = Date.parse(birthDate);
  if (!Number.isFinite(b)) return null;
  return Math.floor((now - b) / (365.2425 * 86_400_000));
}

function restingAt(resting: Parsed["resting"], ms: number): number | null {
  if (!resting.length) return null;
  // Latest resting HR at or before the workout, within 30 days; else the median of all.
  let lo = 0, hi = resting.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (resting[mid].ms <= ms) lo = mid + 1; else hi = mid; }
  const prev = resting[lo - 1];
  if (prev && ms - prev.ms <= 30 * 86_400_000) return prev.bpm;
  const sorted = resting.map((r) => r.bpm).sort((x, y) => x - y);
  return sorted[sorted.length >> 1];
}

function metricsFor(w: HealthWorkout, p: Parsed, maxHr: number, importedAt: string): SessionMetrics {
  const { ts, bpm } = p.hr;
  const s0 = Math.floor(w.startMs / 1000), s1 = Math.ceil(w.endMs / 1000);
  const i0 = lowerBound(ts, s0), i1 = lowerBound(ts, s1 + 1);
  const wts = ts.subarray(i0, i1), wbpm = bpm.subarray(i0, i1);

  let avgHr = w.avgHr, minHr = w.minHr, maxSeen = w.maxHr;
  if (wts.length && (avgHr == null || minHr == null || maxSeen == null)) {
    let sum = 0, mn = Infinity, mx = -Infinity;
    for (let i = 0; i < wbpm.length; i++) { sum += wbpm[i]; mn = Math.min(mn, wbpm[i]); mx = Math.max(mx, wbpm[i]); }
    avgHr ??= sum / wbpm.length;
    minHr ??= mn;
    maxSeen ??= mx;
  }

  const m: SessionMetrics = {
    source: "apple_health",
    sourceApp: w.sourceName,
    externalId: externalIdOf(w),
    importedAt,
    activityType: w.activityType,
  };
  const set = <K extends keyof SessionMetrics>(k: K, v: SessionMetrics[K] | undefined) => { if (v !== undefined) m[k] = v; };
  set("avgHr", round(avgHr));
  set("maxHr", round(maxSeen));
  set("minHr", round(minHr));
  set("activeKcal", round(w.activeKcal));
  set("totalKcal", w.activeKcal != null && w.basalKcal != null ? round(w.activeKcal + w.basalKcal) : undefined);
  set("distanceKm", round(w.distanceKm, 2));
  if (wts.length >= 2) {
    const zones = hrZoneSeconds(wts, wbpm, s0, s1, maxHr, restingAt(p.resting, w.startMs));
    m.hrZonesSec = zones;
    m.effort = effortFromZones(zones);
  }
  return m;
}

/** How much a duplicate recording carries; the richer one wins. */
function richness(w: HealthWorkout) {
  return (w.avgHr != null ? 4 : 0) + (w.activeKcal != null ? 2 : 0) + (w.distanceKm != null ? 1 : 0) + w.durationMin / 1e4;
}

// ------------------------------------------------------------------ plan

type NewSession = NewRecord<WorkoutSession>;
type NewCardio = NewRecord<CardioEntry>;
type NewBodyweight = NewRecord<BodyweightEntry>;

interface Merge { sessionId: string; extId: string; metrics: SessionMetrics; dateKey: DateKey }

/** Every source id a row is known by: metrics.externalId plus metrics.externalIds. */
function idsOf(m: SessionMetrics | null | undefined): string[] {
  if (!m) return [];
  const out = m.externalIds ? [...m.externalIds] : [];
  if (m.externalId) out.push(m.externalId);
  return out;
}

function emptyPreview(): ImportPreview {
  return { source: "apple_health", workouts: 0, merged: 0, sets: 0, newExercises: [], cardio: 0, bodyweights: 0, duplicates: 0, dateRange: null, warnings: [] };
}

function rangeOf(keys: DateKey[]): ImportPreview["dateRange"] {
  if (!keys.length) return null;
  let from = keys[0], to = keys[0];
  for (const k of keys) { if (k < from) from = k; if (k > to) to = k; }
  return { from, to };
}

/** Keep one recording per real workout when two apps wrote the same session to Health. */
function dropCrossSourceDuplicates(ws: HealthWorkout[]): { kept: HealthWorkout[]; dropped: number } {
  const sorted = [...ws].sort((a, b) => a.startMs - b.startMs);
  const kept: HealthWorkout[] = [];
  let dropped = 0;
  const kindOf = (w: HealthWorkout) => (isStrengthType(w.activityType) ? "strength" : cardioTypeFor(w.activityType));
  for (const w of sorted) {
    let clash = -1;
    for (let i = kept.length - 1; i >= 0 && w.startMs - kept[i].endMs < 6 * 3_600_000; i--) {
      const k = kept[i];
      if (k.sourceName !== w.sourceName && kindOf(k) === kindOf(w) && sameWindow(k.startMs, k.endMs, w.startMs, w.endMs)) { clash = i; break; }
    }
    if (clash < 0) { kept.push(w); continue; }
    dropped++;
    if (richness(w) > richness(kept[clash])) kept[clash] = w;
  }
  return { kept, dropped };
}

/**
 * Parse an Apple Health export (export.zip or export.xml) and plan the import. Nothing is written
 * until plan.apply(). Re-applying, or importing the same export again later, skips what is already
 * there (externalId `health:<activityType>|<startDate>` on sessions and cardio; one bodyweight per day).
 */
export async function planHealthImport(file: Blob, opts: HealthImportOptions = {}): Promise<ImportPlan> {
  const settings = await getSettings();
  const tz = opts.timeZone ?? settings.timezone ?? DEFAULT_TZ;
  const parsed = await parseExport(file, opts.onProgress);
  const preview = emptyPreview();
  const importedAt = new Date().toISOString();

  if (parsed.oversized) preview.warnings.push(`${parsed.oversized} oversized element(s) in the export were skipped.`);
  if (parsed.hrDropped) preview.warnings.push("Heart-rate history was too large to keep in full; the oldest samples were skipped, so older workouts may lack effort scores.");
  if (!parsed.workouts.length) preview.warnings.push("No workouts found in this export.");

  // Max HR: the highest workout HR seen in the data, or 220 - age if higher.
  let observedMax: number | null = null;
  for (const w of parsed.workouts) {
    const s0 = Math.floor(w.startMs / 1000), s1 = Math.ceil(w.endMs / 1000);
    const { ts, bpm } = parsed.hr;
    for (let i = lowerBound(ts, s0); i < ts.length && ts[i] <= s1; i++) if (bpm[i] <= 230) observedMax = Math.max(observedMax ?? 0, bpm[i]);
    if (w.maxHr != null && w.maxHr <= 230) observedMax = Math.max(observedMax ?? 0, w.maxHr);
  }
  const maxHr = resolveMaxHr(observedMax, ageFrom(settings.profile?.birthDate));

  const db = getDb();
  const [sessions, cardioRows, bodyRows] = await Promise.all([db.sessions.toArray(), db.cardio.toArray(), db.bodyweights.toArray()]);
  // Deleted rows still count as "already imported" so a re-import never resurrects them.
  const knownIds = new Set<string>();
  for (const r of [...sessions, ...cardioRows]) for (const id of idsOf(r.metrics)) knownIds.add(id);
  const mergeTargets = sessions.filter((s) => !s.deletedAt && s.startedAt && s.metrics?.source !== "apple_health");
  const windowOf = (s: WorkoutSession) => {
    const a = Date.parse(s.startedAt!);
    const b = s.endedAt ? Date.parse(s.endedAt) : a + Math.max(s.activeMs, 0);
    return [a, b] as const;
  };

  const { kept, dropped } = dropCrossSourceDuplicates(parsed.workouts);
  preview.duplicates += dropped;

  const newSessions: NewSession[] = [];
  const newCardio: NewCardio[] = [];
  const merges: Merge[] = [];
  const claimed = new Set<string>();
  const keys: DateKey[] = [];

  for (const w of kept) {
    const extId = externalIdOf(w);
    if (knownIds.has(extId)) { preview.duplicates++; continue; }
    knownIds.add(extId);
    const dateKey = dateKeyOf(w.startMs, tz);
    const metrics = metricsFor(w, parsed, maxHr, importedAt);
    const startedAt = new Date(w.startMs).toISOString();
    const endedAt = new Date(w.endMs).toISOString();

    if (isStrengthType(w.activityType)) {
      const target = mergeTargets.find((s) => {
        if (claimed.has(s.id)) return false;
        const [a, b] = windowOf(s);
        if (b <= a && Math.abs(a - w.startMs) > 15 * 60_000) return false; // e.g. rest-day markers
        return sameWindow(a, b, w.startMs, w.endMs);
      });
      if (target) {
        const prev = target.metrics ?? {};
        claimed.add(target.id);
        const merged: SessionMetrics = { ...prev };
        const fields = ["avgHr", "maxHr", "minHr", "activeKcal", "totalKcal", "effort", "hrZonesSec", "activityType"] as const;
        for (const f of fields) if (metrics[f] !== undefined) (merged as Record<string, unknown>)[f] = metrics[f];
        // The Health id joins externalIds; the session's own externalId (e.g. Hevy's) is never replaced.
        merged.externalIds = [...new Set([...(prev.externalIds ?? []), extId])];
        if (prev.source !== "hevy") {
          merged.source = "apple_health";
          merged.sourceApp = metrics.sourceApp;
        }
        merged.importedAt = importedAt;
        merges.push({ sessionId: target.id, extId, metrics: merged, dateKey: target.dateKey });
        keys.push(target.dateKey);
        continue;
      }
      newSessions.push({
        programId: null, programDayId: null, programDayOrder: null,
        name: STRENGTH[w.activityType],
        dateKey, programWeek: null, isCalibration: false, isDeload: false,
        status: "completed", startedAt, endedAt,
        activeMs: Math.round(w.durationMin * 60_000), pausedMs: 0, interruptedMs: 0,
        segmentStartedAt: null, lastSeenAt: endedAt, currentExerciseId: null, restTimer: null,
        notes: "", safetyAck: false, stoppedForSafety: false,
        metrics,
      });
      keys.push(dateKey);
      continue;
    }

    const type = cardioTypeFor(w.activityType);
    const durationMin = Math.round(w.durationMin * 10) / 10;
    const distanceKm = metrics.distanceKm ?? null;
    newCardio.push({
      dateKey, startedAt, sessionId: null, type, durationMin, distanceKm,
      inclinePct: null, resistance: null,
      speedKmh: distanceKm != null && durationMin > 0 ? Math.round((distanceKm / (durationMin / 60)) * 10) / 10 : null,
      avgHr: metrics.avgHr ?? null,
      metrics,
      notes: type === "other" ? prettyActivity(w.activityType) : "",
    });
    keys.push(dateKey);
  }

  // Bodyweight: latest reading per day; skip days that already have one.
  const haveDay = new Set(bodyRows.filter((b) => !b.deletedAt).map((b) => b.dateKey));
  const perDay = new Map<DateKey, BodyMass>();
  for (const b of parsed.bodyMass) {
    const k = dateKeyOf(b.ms, tz);
    const cur = perDay.get(k);
    if (!cur || b.ms > cur.ms) perDay.set(k, b);
  }
  const newBody: NewBodyweight[] = [];
  for (const [dateKey, b] of [...perDay].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (haveDay.has(dateKey)) { preview.duplicates++; continue; }
    newBody.push({ dateKey, measuredAt: new Date(b.ms).toISOString(), weightKg: Math.round(b.kg * 100) / 100, note: "Apple Health" });
    keys.push(dateKey);
  }

  preview.workouts = newSessions.length;
  preview.merged = merges.length;
  preview.cardio = newCardio.length;
  preview.bodyweights = newBody.length;
  preview.dateRange = rangeOf(keys);
  if (parsed.workouts.length && !newSessions.length && !merges.length && !newCardio.length && !newBody.length) {
    preview.warnings.push("Everything in this export is already in Dusk.");
  }

  const apply = async (onProgress?: (fraction: number) => void): Promise<ImportPreview> => {
    const done = emptyPreview();
    done.warnings = [...preview.warnings.filter((w) => !w.startsWith("Everything"))];
    // Re-check against the database so apply() can run twice safely.
    const [s2, c2, b2] = await Promise.all([db.sessions.toArray(), db.cardio.toArray(), db.bodyweights.toArray()]);
    const ids = new Set<string>();
    for (const r of [...s2, ...c2]) for (const id of idsOf(r.metrics)) ids.add(id);
    const days = new Set(b2.filter((b) => !b.deletedAt).map((b) => b.dateKey));
    const byId = new Map(s2.map((s) => [s.id, s]));
    const doneKeys: DateKey[] = [];

    type Job = () => Promise<void>;
    const jobs: Job[] = [];
    for (const s of newSessions) jobs.push(async () => {
      if (ids.has(s.metrics!.externalId!)) { done.duplicates++; return; }
      await repo.create("sessions", s); ids.add(s.metrics!.externalId!); done.workouts++; doneKeys.push(s.dateKey);
    });
    for (const m of merges) jobs.push(async () => {
      const cur = byId.get(m.sessionId);
      if (!cur || cur.deletedAt) return;
      if (idsOf(cur.metrics).includes(m.extId)) { done.duplicates++; return; }
      await repo.update("sessions", m.sessionId, { metrics: m.metrics }); done.merged++; doneKeys.push(m.dateKey);
    });
    for (const c of newCardio) jobs.push(async () => {
      if (ids.has(c.metrics!.externalId!)) { done.duplicates++; return; }
      await repo.create("cardio", c); ids.add(c.metrics!.externalId!); done.cardio++; doneKeys.push(c.dateKey);
    });
    for (const b of newBody) jobs.push(async () => {
      if (days.has(b.dateKey)) { done.duplicates++; return; }
      await repo.create("bodyweights", b); days.add(b.dateKey); done.bodyweights++; doneKeys.push(b.dateKey);
    });

    const BATCH = 200;
    for (let i = 0; i < jobs.length; i += BATCH) {
      const slice = jobs.slice(i, i + BATCH);
      await repo.batch(["sessions", "cardio", "bodyweights"], async () => { for (const j of slice) await j(); });
      onProgress?.(Math.min(1, (i + slice.length) / jobs.length));
    }
    if (!jobs.length) onProgress?.(1);
    done.duplicates += preview.duplicates;
    done.dateRange = rangeOf(doneKeys);
    return done;
  };

  return { preview, apply };
}
