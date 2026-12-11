import type { Exercise, Muscle, WorkoutSession, WorkoutSet } from "@/lib/types";
import { addDays, formatDateKey } from "@/lib/time";
import { countsForWork } from "@/lib/training/stats";

export function workoutShareData(session: WorkoutSession, sessions: WorkoutSession[], sets: WorkoutSet[], exercises: Map<string, Exercise>) {
  const work = sets.filter(set => !set.deletedAt && countsForWork(set));
  const workoutIds = new Set(work.map(set => set.sessionId));
  const completed = sessions.filter(s => !s.deletedAt && s.status === "completed" && !s.stoppedForSafety && workoutIds.has(s.id));
  const sessionSets = work.filter(set => set.sessionId === session.id);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(session.dateKey, index - 6);
    const ids = completed.filter(s => s.dateKey === date).map(s => s.id);
    return { date, label: formatDateKey(date, { weekday: "short" }), ids };
  });
  const weeklyIds = new Set(days.flatMap(day => day.ids));
  const weekSets = work.filter(set => weeklyIds.has(set.sessionId));
  function muscles(rows: WorkoutSet[]) {
    const primary = new Set<Muscle>();
    const secondary = new Set<Muscle>();
    for (const id of new Set(rows.map(row => row.exerciseId))) {
      const exercise = exercises.get(id);
      for (const muscle of exercise?.primaryMuscles ?? []) primary.add(muscle);
      for (const muscle of exercise?.secondaryMuscles ?? []) secondary.add(muscle);
    }
    for (const muscle of primary) secondary.delete(muscle);
    return { primary, secondary };
  }

  const ordinal = completed.filter(s => s.dateKey < session.dateKey || (s.dateKey === session.dateKey && (s.endedAt ?? s.updatedAt) <= (session.endedAt ?? session.updatedAt))).length;
  const previousIds = new Set(completed.filter(s => s.id !== session.id && (s.dateKey < session.dateKey || (s.dateKey === session.dateKey && (s.endedAt ?? s.updatedAt) < (session.endedAt ?? session.updatedAt)))).map(s => s.id));
  const records = sessionSets.filter(set => set.isPr && set.reps !== null && set.reps > 0).map(set => {
    // Compare reps at the exact same recorded load. Keep only the best matching set per session.
    const bySession = new Map<string, WorkoutSet>();
    for (const prior of work) {
      if (!previousIds.has(prior.sessionId) || prior.exerciseId !== set.exerciseId || prior.weight !== set.weight || prior.reps === null || prior.reps <= 0) continue;
      const existing = bySession.get(prior.sessionId);
      if (!existing || prior.reps > (existing.reps ?? 0)) bySession.set(prior.sessionId, prior);
    }
    const history = [...bySession.values()].sort((a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? "")).slice(-5);
    return { set, history, previousBest: history.length ? Math.max(...[...bySession.values()].map(row => row.reps ?? 0)) : null };
  });
  return { sessionSets, weekSets, sessionMuscles: muscles(sessionSets), weekMuscles: muscles(weekSets), days, weeklyCount: weeklyIds.size, ordinal, records };
}
