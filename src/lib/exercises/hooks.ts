"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "../db";
import { repo, type NewRecord } from "../repo";
import type { Exercise, ID, LoadType, WorkoutSession } from "../types";
import { buildExerciseHistory, programmeExerciseIds, programmeUsage, type ExerciseHistory, type ProgrammeUsage } from "./history";

/** All live (non-deleted) exercises, A–Z. undefined while loading. */
export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(async () => {
    const all = await getDb().exercises.toArray();
    return all.filter((e) => !e.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
  }, []);
}

/** One exercise (including soft-deleted, so the page can say so). null = not found. */
export function useExercise(id: ID | undefined): Exercise | null | undefined {
  return useLiveQuery(async () => (id ? (await getDb().exercises.get(id)) ?? null : null), [id]);
}

/** IDs of exercises in the active programme. undefined while loading. */
export function useProgrammeIds(): Set<ID> | undefined {
  return useLiveQuery(async () => programmeExerciseIds(await getDb().programs.toArray()), []);
}

export function useProgrammeUsage(exerciseId: ID | undefined): ProgrammeUsage[] | undefined {
  return useLiveQuery(async () => (exerciseId ? programmeUsage(exerciseId, await getDb().programs.toArray()) : []), [exerciseId]);
}

export function useExerciseHistory(exerciseId: ID | undefined, loadType: LoadType | undefined): ExerciseHistory | undefined {
  return useLiveQuery(async () => {
    if (!exerciseId || !loadType) return { sessions: [], best: null, bestE1rm: null, totalSets: 0 };
    const db = getDb();
    const sets = await db.sets.where("exerciseId").equals(exerciseId).toArray();
    const sessionIds = [...new Set(sets.map((s) => s.sessionId))];
    const sessions = (await db.sessions.bulkGet(sessionIds)).filter((s): s is WorkoutSession => !!s);
    return buildExerciseHistory(exerciseId, sets, sessions, loadType);
  }, [exerciseId, loadType]);
}

/** Most recently trained exercise ids (completed sets), newest first. */
export function useRecentExerciseIds(limit = 12): ID[] | undefined {
  return useLiveQuery(async () => {
    const out: ID[] = [];
    await getDb().sets.orderBy("completedAt").reverse().until(() => out.length >= limit).each((s) => {
      if (!s.deletedAt && s.completedAt && !out.includes(s.exerciseId)) out.push(s.exerciseId);
    });
    return out;
  }, [limit]);
}

// ------------------------------------------------------------------ writes (custom exercises only)

export type ExerciseDraft = Omit<NewRecord<Exercise>, "isCustom" | "id">;

export async function createCustomExercise(draft: ExerciseDraft): Promise<Exercise> {
  return repo.create("exercises", { ...draft, isCustom: true });
}

export async function updateCustomExercise(id: ID, draft: ExerciseDraft) {
  return repo.update("exercises", id, { ...draft });
}

/** Soft delete; undo with restoreExercise. Logged sets keep their exerciseId. */
export async function deleteCustomExercise(id: ID) {
  return repo.remove("exercises", id);
}

export async function restoreExercise(id: ID) {
  return repo.restore("exercises", id);
}
