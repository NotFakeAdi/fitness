"use client";
import { getDb } from "./db";
import { create, nowIso } from "./repo";
import { defaultSettings } from "./settings";
import { buildSeedProgram, PROGRAM_ID } from "./seed/program";
import { buildSeedExercises } from "./seed/exercises";

/**
 * First-run setup. Idempotent: safe to call on every app start.
 * Seeds only reference data (settings defaults, the exercise library, the
 * user's real programme). It never seeds workouts, food, bodyweight or any
 * other personal records.
 */
export async function bootstrap() {
  const db = getDb();
  const done = await db.meta.get("bootstrap:v1");
  if (!done) {
    const t = nowIso();
    if (!(await db.settings.get("settings"))) {
      const s = defaultSettings(t);
      await create("settings", { ...s });
    }
    const exercises = buildSeedExercises(t);
    for (const ex of exercises) {
      if (!(await db.exercises.get(ex.id))) await create("exercises", ex);
    }
    if (!(await db.programs.get(PROGRAM_ID))) {
      const p = buildSeedProgram(t);
      await create("programs", p);
    }
    await db.meta.put({ key: "bootstrap:v1", value: t });
  }
}
