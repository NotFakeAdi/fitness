"use client";
import { getDb } from "./db";
import { create, nowIso } from "./repo";
import { defaultSettings } from "./settings";
import { SEED_EXERCISE_COUNT, SEED_EXERCISES_META_KEY, SEED_EXERCISES_VERSION } from "./seed/exercises-version";

/**
 * First-run setup. Idempotent: safe to call on every app start.
 * Seeds only reference data (settings defaults and the exercise library).
 * New installs start with no programme: the user picks a ready-made split or
 * builds their own (lib/programs). A device that already holds a programme
 * (including the original owner's seeded one, PROGRAM_ID in seed/program.ts)
 * keeps it untouched. It never seeds workouts, food, bodyweight or any other
 * personal records.
 */
let inflight: Promise<void> | null = null;

/** Single-flight: React dev mode runs effects twice; both calls share one run. */
export function bootstrap(): Promise<void> {
  if (!inflight) inflight = run().catch((e) => { inflight = null; throw e; });
  return inflight;
}

/** One bootstrap pass without the single-flight cache (exported for tests). */
export async function run() {
  const db = getDb();
  const done = await db.meta.get("bootstrap:v1");
  if (!done) {
    const t = nowIso();
    if (!(await db.settings.get("settings"))) {
      const s = defaultSettings(t);
      await create("settings", { ...s });
    }
    await db.meta.put({ key: "bootstrap:v1", value: t });
  }
  await ensureSeedExercises();
}

/**
 * Tops up the exercise library with any missing built-in ids (new seed
 * exercises, or a device that bootstrapped before the library existed).
 *
 * The seed module is large, so it is imported only when needed: when the
 * stored seed version (meta "seed:exercises") differs from the current one, or
 * the table has fewer rows than the seed has exercises. Otherwise app start
 * never loads it. Returns whether the seed was loaded.
 */
export async function ensureSeedExercises(): Promise<boolean> {
  const db = getDb();
  const marker = await db.meta.get(SEED_EXERCISES_META_KEY);
  if (marker?.value === SEED_EXERCISES_VERSION && (await db.exercises.count()) >= SEED_EXERCISE_COUNT) return false;
  const { buildSeedExercises } = await import("./seed/exercises");
  const existing = new Set((await db.exercises.toCollection().primaryKeys()) as string[]);
  for (const ex of buildSeedExercises(nowIso())) {
    if (!existing.has(ex.id)) await create("exercises", ex);
  }
  await db.meta.put({ key: SEED_EXERCISES_META_KEY, value: SEED_EXERCISES_VERSION });
  return true;
}
