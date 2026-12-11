import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { getGym } from "@/lib/gym";
import { getSettings } from "@/lib/settings";
import type {
  DateKey, Exercise, ID, LoadType, Program, ProgramChange, ProgramDay, ProgramExercise, Recommendation, Settings,
  SetKind, WorkoutExercise, WorkoutSession, WorkoutSet,
} from "@/lib/types";
import { endClock, resume, startClock, startRest } from "./clock";
import { backoffLoad, isLowerBody, loadKindFor } from "./loads";
import { evaluate, lastTopLoad, prescribe, toRecommendation, type Decision, type ExercisePerformance } from "./progression";
import { weekFlags } from "./rotation";
import { detectPrs, type PrHit } from "./stats";

/**
 * Training data operations. Every write goes through lib/repo.ts.
 * UI code calls these; they never touch Dexie tables for writing.
 *
 * Notes:
 *  - WorkoutSession.currentExerciseId stores a WorkoutExercise (sessionExercises row) id.
 *  - Progression history only uses COMPLETED sessions. Abandoned sessions (including
 *    "stopped for safety") never count as failed reps.
 */

const db = () => getDb();
const nowMs = () => Date.now();

// ------------------------------------------------------------------ lookups

export async function getExercise(id: ID): Promise<Exercise | undefined> {
  return db().exercises.get(id);
}

export function prettyExerciseName(id: string) {
  const s = id.replace(/-/g, " ").replace(/\bdb\b/gi, "DB").replace(/\bohp\b/gi, "OHP").replace(/\brdl\b/gi, "RDL");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function exerciseLoadType(ex: Exercise | undefined, exerciseId: string): LoadType {
  if (ex) return ex.loadType;
  if (exerciseId.includes("smith")) return "plates";
  if (exerciseId.includes("assisted")) return "assisted";
  return "weight";
}

/** Default rest: ProgramExercise.restSec overrides; otherwise main / compound / isolation from settings. */
export function defaultRestSec(pe: Pick<ProgramExercise, "restSec" | "role"> | null, ex: Exercise | undefined, settings: Pick<Settings, "rest">, role: "main" | "accessory" = pe?.role ?? "accessory"): number {
  if (pe?.restSec) return pe.restSec;
  if (role === "main") return settings.rest.mainSec;
  if (ex?.category === "isolation") return settings.rest.isolationSec;
  if (ex?.category === "compound") return settings.rest.compoundSec;
  return settings.rest.compoundSec;
}

/** Completed-session history of one exercise, newest first. */
export async function exerciseHistory(exerciseId: ID, opts: { excludeSessionId?: ID; includeSessionId?: ID } = {}): Promise<ExercisePerformance[]> {
  const sets = (await db().sets.where("exerciseId").equals(exerciseId).toArray()).filter((s) => !s.deletedAt);
  const ids = [...new Set(sets.map((s) => s.sessionId))].filter((id) => id !== opts.excludeSessionId);
  const sessions = (await db().sessions.bulkGet(ids)).filter(
    (s): s is WorkoutSession => !!s && !s.deletedAt && (s.status === "completed" || s.id === opts.includeSessionId),
  );
  sessions.sort((a, b) => ((a.endedAt ?? a.startedAt ?? "") < (b.endedAt ?? b.startedAt ?? "") ? 1 : -1));
  return sessions.map((s) => ({
    sessionId: s.id,
    dateKey: s.dateKey,
    isDeload: s.isDeload,
    isCalibration: s.isCalibration,
    sets: sets
      .filter((x) => x.sessionId === s.id)
      .sort((a, b) => a.order - b.order)
      .map((x) => ({ kind: x.kind, weight: x.weight, reps: x.reps, rir: x.rir, completed: !!x.completedAt })),
  }));
}

// ------------------------------------------------------------------ programme mutations (serialized)

let programChain: Promise<unknown> = Promise.resolve();

/** Read-modify-write the programme from the database (never from a stale UI copy). Serialized. */
export function mutateProgram(programId: ID, fn: (p: Program) => Partial<Program> | void): Promise<Program | undefined> {
  const run = async () => {
    const p = await db().programs.get(programId);
    if (!p) return undefined;
    const patch = fn(structuredClone(p));
    if (!patch) return p;
    return repo.update("programs", programId, patch);
  };
  const next = programChain.then(run, run);
  programChain = next.catch(() => undefined);
  return next;
}

export function findProgramExercise(p: Program, peId: ID): { day: ProgramDay; pe: ProgramExercise } | null {
  for (const day of p.days) {
    const pe = day.exercises.find((e) => e.id === peId);
    if (pe) return { day, pe };
  }
  return null;
}

// ------------------------------------------------------------------ starting sessions

async function liveSession(): Promise<WorkoutSession | undefined> {
  const rows = await db().sessions.where("status").anyOf("in_progress", "paused", "interrupted").toArray();
  return rows.find((s) => !s.deletedAt);
}

function baseSession(now: number, today: DateKey): Omit<WorkoutSession, "id" | "createdAt" | "updatedAt" | "deletedAt" | "rev" | "name" | "programId" | "programDayId" | "programDayOrder" | "programWeek" | "isCalibration" | "isDeload"> {
  return {
    ...startClock(now),
    dateKey: today,
    currentExerciseId: null,
    notes: "",
    safetyAck: true,
    stoppedForSafety: false,
  };
}

async function addPrescribedExercise(session: WorkoutSession, pe: ProgramExercise, order: number, settings: Settings) {
  const ex = await getExercise(pe.exerciseId);
  const kind = loadKindFor(ex, pe.exerciseId);
  const history = await exerciseHistory(pe.exerciseId);
  const rx = prescribe(pe, { loadKind: kind, isCalibration: session.isCalibration, isDeload: session.isDeload, lastTopLoad: lastTopLoad(history), gym: getGym(settings) });
  const we = await repo.create("sessionExercises", {
    sessionId: session.id,
    exerciseId: pe.exerciseId,
    programExerciseId: pe.id,
    order,
    role: pe.role,
    prescription: structuredClone(pe),
    notes: "",
    restSec: defaultRestSec(pe, ex, settings),
  });
  let i = 0;
  for (const ps of rx.sets) {
    await repo.create("sets", {
      sessionId: session.id, workoutExerciseId: we.id, exerciseId: pe.exerciseId, order: i++, kind: ps.kind,
      targetWeight: ps.targetWeight, targetRepMin: ps.repMin, targetRepMax: ps.repMax, targetRir: ps.targetRir,
      weight: null, reps: null, rir: null, completedAt: null, isPr: false,
    });
  }
  return we;
}

/** Start the programme day. Refuses if another workout is live. */
export async function startProgramWorkout(program: Program, day: ProgramDay, today: DateKey): Promise<WorkoutSession> {
  const live = await liveSession();
  if (live) return live;
  const settings = await getSettings();
  const flags = weekFlags(program, today);
  const session = await repo.create("sessions", {
    ...baseSession(nowMs(), today),
    programId: program.id,
    programDayId: day.id,
    programDayOrder: day.order,
    name: day.name,
    programWeek: flags.week,
    isCalibration: flags.isCalibration,
    isDeload: flags.isDeload,
  });
  let order = 0;
  let first: WorkoutExercise | null = null;
  for (const pe of day.exercises) {
    const we = await addPrescribedExercise(session, pe, order++, settings);
    first ??= we;
  }
  if (first) await repo.update("sessions", session.id, { currentExerciseId: first.id });
  return { ...session, currentExerciseId: first?.id ?? null };
}

export async function startEmptyWorkout(today: DateKey, name = "Custom workout"): Promise<WorkoutSession> {
  const live = await liveSession();
  if (live) return live;
  return repo.create("sessions", {
    ...baseSession(nowMs(), today),
    programId: null, programDayId: null, programDayOrder: null, name,
    programWeek: null, isCalibration: false, isDeload: false,
  });
}

/**
 * Rest day: recorded as a lightweight completed session (no exercises) on the rest day's rotation
 * position, so the rotation moves on and the calendar day counts as done.
 */
export async function completeRestDay(program: Program, day: ProgramDay, today: DateKey, notes = ""): Promise<WorkoutSession> {
  const t = new Date().toISOString();
  const flags = weekFlags(program, today);
  return repo.create("sessions", {
    programId: program.id, programDayId: day.id, programDayOrder: day.order, name: day.name, dateKey: today,
    programWeek: flags.week, isCalibration: flags.isCalibration, isDeload: flags.isDeload,
    status: "completed", startedAt: t, endedAt: t, activeMs: 0, pausedMs: 0, interruptedMs: 0,
    segmentStartedAt: null, lastSeenAt: t, currentExerciseId: null, restTimer: null, notes,
    safetyAck: false, stoppedForSafety: false,
  });
}

// ------------------------------------------------------------------ editing a live session

export async function addExerciseToSession(sessionId: ID, exerciseId: ID): Promise<WorkoutExercise> {
  const settings = await getSettings();
  const ex = await getExercise(exerciseId);
  const existing = (await db().sessionExercises.where("sessionId").equals(sessionId).toArray()).filter((e) => !e.deletedAt);
  const order = existing.reduce((m, e) => Math.max(m, e.order + 1), 0);
  const we = await repo.create("sessionExercises", {
    sessionId, exerciseId, programExerciseId: null, order, role: "accessory", prescription: null, notes: "",
    restSec: defaultRestSec(null, ex, settings, "accessory"),
  });
  for (let i = 0; i < 3; i++) {
    await repo.create("sets", {
      sessionId, workoutExerciseId: we.id, exerciseId, order: i, kind: "working",
      targetWeight: null, targetRepMin: null, targetRepMax: null, targetRir: null,
      weight: null, reps: null, rir: null, completedAt: null, isPr: false,
    });
  }
  await repo.update("sessions", sessionId, { currentExerciseId: we.id });
  return we;
}

export async function removeSessionExercise(weId: ID) {
  const sets = await db().sets.where("workoutExerciseId").equals(weId).toArray();
  for (const s of sets) if (!s.deletedAt) await repo.remove("sets", s.id);
  await repo.remove("sessionExercises", weId);
}

export async function restoreSessionExercise(weId: ID, setIds: ID[]) {
  await repo.restore("sessionExercises", weId);
  for (const id of setIds) await repo.restore("sets", id);
}

export async function moveSessionExercise(sessionId: ID, weId: ID, dir: -1 | 1) {
  const list = (await db().sessionExercises.where("sessionId").equals(sessionId).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.order - b.order);
  const i = list.findIndex((e) => e.id === weId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  for (let k = 0; k < list.length; k++) if (list[k].order !== k) await repo.update("sessionExercises", list[k].id, { order: k });
}

export async function addSet(weId: ID, kind?: SetKind): Promise<WorkoutSet | undefined> {
  const we = await db().sessionExercises.get(weId);
  if (!we) return;
  const sets = (await db().sets.where("workoutExerciseId").equals(weId).toArray()).filter((s) => !s.deletedAt).sort((a, b) => a.order - b.order);
  if (kind === "warmup") {
    const minOrder = sets.length ? sets[0].order : 0;
    const firstWork = sets.find((s) => s.kind !== "warmup");
    return repo.create("sets", {
      sessionId: we.sessionId, workoutExerciseId: weId, exerciseId: we.exerciseId, order: minOrder - 1, kind: "warmup",
      targetWeight: null, targetRepMin: firstWork?.targetRepMin ?? null, targetRepMax: null, targetRir: null,
      weight: null, reps: null, rir: null, completedAt: null, isPr: false,
    });
  }
  const last = [...sets].reverse().find((s) => s.kind !== "warmup");
  const k: SetKind = kind ?? (last?.kind === "top" ? "backoff" : last?.kind ?? "working");
  const template = [...sets].reverse().find((s) => s.kind === k) ?? last;
  let targetWeight = template?.targetWeight ?? null;
  if (k === "backoff" && template?.kind === "top" && targetWeight !== null) {
    const ex = await getExercise(we.exerciseId);
    targetWeight = backoffLoad(loadKindFor(ex, we.exerciseId), targetWeight, getGym(await getSettings()));
  }
  return repo.create("sets", {
    sessionId: we.sessionId, workoutExerciseId: weId, exerciseId: we.exerciseId,
    order: (sets.length ? sets[sets.length - 1].order : -1) + 1, kind: k,
    targetWeight, targetRepMin: template?.targetRepMin ?? null, targetRepMax: template?.targetRepMax ?? null, targetRir: template?.targetRir ?? null,
    weight: null, reps: null, rir: null, completedAt: null, isPr: false,
  });
}

/** Add an actual set to a past workout without starting a timer or guessing its time. */
export async function addHistoricalSet(weId: ID, kind: "warmup" | "working", values: {
  weight: number | null; reps: number; rir: number | null; durationSec?: number;
}): Promise<void> {
  const { weight, reps, rir, durationSec } = values;
  if (!Number.isInteger(reps) || reps < 1
    || (weight !== null && (!Number.isFinite(weight) || weight < 0))
    || (rir !== null && (!Number.isFinite(rir) || rir < 0))
    || (durationSec != null && (!Number.isFinite(durationSec) || durationSec <= 0))) {
    throw new Error("Invalid set values");
  }
  await repo.batch(["sessions", "sessionExercises", "sets"], async () => {
    const we = await db().sessionExercises.get(weId);
    const session = we ? await db().sessions.get(we.sessionId) : undefined;
    if (!we || we.deletedAt || !session || session.deletedAt || session.status !== "completed") {
      throw new Error("Completed workout unavailable");
    }
    const sets = (await db().sets.where("workoutExerciseId").equals(weId).toArray())
      .filter((set) => !set.deletedAt);
    const order = kind === "warmup"
      ? Math.min(0, ...sets.map((set) => set.order)) - 1
      : Math.max(-1, ...sets.map((set) => set.order)) + 1;
    await repo.create("sets", {
      sessionId: session.id, workoutExerciseId: weId, exerciseId: we.exerciseId, order, kind,
      targetWeight: null, targetRepMin: null, targetRepMax: null, targetRir: null,
      weight, reps, rir, isPr: false,
      completedAt: session.endedAt ?? session.startedAt ?? session.createdAt,
      metrics: { addedFromHistory: true, durationSec },
    });
  });
}

export async function removeSet(setId: ID) {
  await repo.remove("sets", setId);
}

/** Every earlier completed set of this exercise (any non-deleted session), excluding `setId`. */
async function priorSets(exerciseId: ID, setId: ID): Promise<WorkoutSet[]> {
  const sets = (await db().sets.where("exerciseId").equals(exerciseId).toArray()).filter((s) => !s.deletedAt && s.completedAt && s.id !== setId);
  const sessionIds = [...new Set(sets.map((s) => s.sessionId))];
  const sessions = await db().sessions.bulkGet(sessionIds);
  const alive = new Set(sessions.filter((s) => s && !s.deletedAt).map((s) => s!.id));
  return sets.filter((s) => alive.has(s.sessionId));
}

export interface CompleteResult {
  prs: PrHit[];
  restSec: number;
}

/**
 * Complete a set. Values: whatever is already typed; empty fields are filled from `fill`
 * (the target or previous values chosen by the UI). Starts the rest timer when enabled.
 */
export async function completeSet(setId: ID, fill: { weight: number | null; reps: number | null; rir: number | null; durationSec?: number }): Promise<CompleteResult | null> {
  const set = await db().sets.get(setId);
  if (!set) return null;
  const we = await db().sessionExercises.get(set.workoutExerciseId);
  const session = await db().sessions.get(set.sessionId);
  const ex = await getExercise(set.exerciseId);
  const settings = await getSettings();
  const weight = set.weight ?? fill.weight;
  const reps = set.reps ?? fill.reps;
  const rir = set.rir ?? fill.rir;
  if (reps === null) return null;

  const prs = detectPrs({ kind: set.kind, weight, reps }, await priorSets(set.exerciseId, setId), exerciseLoadType(ex, set.exerciseId));
  const isPr = prs.length > 0;
  const duration = fill.durationSec;
  await repo.update("sets", setId, {
    weight, reps, rir, completedAt: new Date().toISOString(), isPr,
    ...(duration != null && Number.isFinite(duration) && duration > 0
      ? { metrics: { ...set.metrics, durationSec: duration } }
      : {}),
  });

  const restSec = we?.restSec ?? defaultRestSec(null, ex, settings);
  if (session && (session.status === "in_progress" || session.status === "paused")) {
    // Logging a set while paused means training resumed.
    const patch: Partial<WorkoutSession> = session.status === "paused" ? resume(session, Date.now()) : {};
    if (settings.rest.autoStart && set.kind !== "warmup") patch.restTimer = startRest(setId, restSec, Date.now());
    // Advance the "current exercise" when this exercise has no open sets left.
    const siblings = (await db().sets.where("workoutExerciseId").equals(set.workoutExerciseId).toArray()).filter((s) => !s.deletedAt && s.id !== setId);
    if (siblings.every((s) => s.completedAt)) {
      const list = (await db().sessionExercises.where("sessionId").equals(set.sessionId).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.order - b.order);
      for (const e of list) {
        if (e.id === set.workoutExerciseId) continue;
        const open = (await db().sets.where("workoutExerciseId").equals(e.id).toArray()).some((s) => !s.deletedAt && !s.completedAt);
        if (open) { patch.currentExerciseId = e.id; break; }
      }
    } else {
      patch.currentExerciseId = set.workoutExerciseId;
    }
    await repo.update("sessions", set.sessionId, patch);
  }
  return { prs, restSec };
}

export async function uncompleteSet(setId: ID) {
  const set = await db().sets.get(setId);
  await repo.update("sets", setId, { completedAt: null, isPr: false });
  if (set) {
    const s = await db().sessions.get(set.sessionId);
    if (s?.restTimer?.setId === setId) await repo.update("sessions", s.id, { restTimer: null });
  }
}

// ------------------------------------------------------------------ ending sessions

export interface FinishResult {
  created: Recommendation[];
  verdicts: { exerciseId: ID; programExerciseId: ID; decision: Decision }[];
}

export async function finishWorkout(sessionId: ID): Promise<FinishResult> {
  const s = await db().sessions.get(sessionId);
  if (!s) return { created: [], verdicts: [] };
  await repo.update("sessions", sessionId, endClock(s, Date.now(), "completed"));
  return generateRecommendations(sessionId);
}

/** End without completing. Logged sets stay. Never feeds progression as a failure. */
export async function abandonWorkout(sessionId: ID, opts: { safety?: boolean } = {}) {
  const s = await db().sessions.get(sessionId);
  if (!s) return;
  await repo.update("sessions", sessionId, { ...endClock(s, Date.now(), "abandoned"), stoppedForSafety: !!opts.safety || s.stoppedForSafety });
}

/** Soft-delete a session with its exercises and sets. Returns ids for undo. */
export async function deleteWorkout(sessionId: ID): Promise<{ exerciseIds: ID[]; setIds: ID[] }> {
  const ex = (await db().sessionExercises.where("sessionId").equals(sessionId).toArray()).filter((e) => !e.deletedAt);
  const sets = (await db().sets.where("sessionId").equals(sessionId).toArray()).filter((e) => !e.deletedAt);
  for (const st of sets) await repo.remove("sets", st.id);
  for (const e of ex) await repo.remove("sessionExercises", e.id);
  await repo.remove("sessions", sessionId);
  return { exerciseIds: ex.map((e) => e.id), setIds: sets.map((s) => s.id) };
}

export async function restoreWorkout(sessionId: ID, ids: { exerciseIds: ID[]; setIds: ID[] }) {
  await repo.restore("sessions", sessionId);
  for (const id of ids.exerciseIds) await repo.restore("sessionExercises", id);
  for (const id of ids.setIds) await repo.restore("sets", id);
}

// ------------------------------------------------------------------ recommendations

/**
 * Run the engine for every programme exercise in a completed session. Actionable decisions become
 * pending Recommendations; an older pending one for the same programme exercise is superseded
 * (marked dismissed) so only the newest advice is waiting. Identical pending advice is not duplicated.
 */
export async function generateRecommendations(sessionId: ID): Promise<FinishResult> {
  const s = await db().sessions.get(sessionId);
  if (!s || s.status !== "completed" || !s.programId) return { created: [], verdicts: [] };
  const program = await db().programs.get(s.programId);
  if (!program) return { created: [], verdicts: [] };
  const wes = (await db().sessionExercises.where("sessionId").equals(sessionId).toArray()).filter((e) => !e.deletedAt && e.programExerciseId);
  const created: Recommendation[] = [];
  const verdicts: FinishResult["verdicts"] = [];
  const gym = getGym(await getSettings());

  for (const we of wes) {
    const found = findProgramExercise(program, we.programExerciseId!);
    if (!found) continue;
    const pe = found.pe;
    const ex = await getExercise(pe.exerciseId);
    const history = await exerciseHistory(pe.exerciseId);
    if (history[0]?.sessionId !== sessionId) continue; // a newer session exists; judge from that one
    const d = evaluate(pe, { loadKind: loadKindFor(ex, pe.exerciseId), lowerBody: isLowerBody(ex, pe.exerciseId), gym }, history);
    if (!d) continue;
    verdicts.push({ exerciseId: pe.exerciseId, programExerciseId: pe.id, decision: d });
    if (!d.persist) continue;

    const pending = (await db().recommendations.where("programExerciseId").equals(pe.id).toArray()).filter((r) => !r.deletedAt && r.status === "pending");
    if (pending.some((r) => r.kind === d.kind && r.toWeight === d.toWeight && r.fromWeight === d.fromWeight)) continue;
    for (const r of pending) await repo.update("recommendations", r.id, { status: "dismissed", decidedAt: new Date().toISOString() });
    const rec = await repo.create("recommendations", toRecommendation(d, { programId: program.id, programExerciseId: pe.id, exerciseId: pe.exerciseId, sessionIds: [sessionId] }));
    created.push(rec);
  }
  return { created, verdicts };
}

/**
 * Accept: the ONLY place a prescription changes because of the engine. Sets the programme
 * exercise's startWeight to the recommended load (or `overrideTo`, e.g. the pin the user found),
 * recomputes the back-off load, and appends a changelog entry.
 */
export async function acceptRecommendation(recId: ID, overrideTo?: number | null): Promise<boolean> {
  const rec = await db().recommendations.get(recId);
  if (!rec || rec.status !== "pending") return false;
  const to = overrideTo ?? rec.toWeight;
  if (to !== null && to !== undefined) {
    const ex = await getExercise(rec.exerciseId);
    const kind = loadKindFor(ex, rec.exerciseId);
    const gym = getGym(await getSettings());
    await mutateProgram(rec.programId, (p) => {
      const found = findProgramExercise(p, rec.programExerciseId);
      if (!found) return;
      const from = found.pe.startWeight;
      found.pe.startWeight = to;
      if (found.pe.role === "main" && found.pe.progression === "topset") found.pe.backoffStartWeight = backoffLoad(kind, to, gym);
      const change: ProgramChange = {
        at: new Date().toISOString(), programExerciseId: rec.programExerciseId, exerciseId: rec.exerciseId,
        from, to, note: rec.reason, recommendationId: rec.id,
      };
      return { days: p.days, changelog: [...(p.changelog ?? []), change] };
    });
  }
  await repo.update("recommendations", recId, { status: "accepted", decidedAt: new Date().toISOString(), toWeight: to ?? rec.toWeight });
  return true;
}

export async function dismissRecommendation(recId: ID) {
  await repo.update("recommendations", recId, { status: "dismissed", decidedAt: new Date().toISOString() });
}
