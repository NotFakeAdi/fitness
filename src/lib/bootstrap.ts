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
let inflight: Promise<void> | null = null;

/** Single-flight: React dev mode runs effects twice; both calls share one run. */
export function bootstrap(): Promise<void> {
  if (!inflight) inflight = run().catch((e) => { inflight = null; throw e; });
  return inflight;
}

async function run() {
  const db = getDb();
  const done = await db.meta.get("bootstrap:v1");
  if (!done) {
    const t = nowIso();
    if (!(await db.settings.get("settings"))) {
      const s = defaultSettings(t);
      await create("settings", { ...s });
    }
    if (!(await db.programs.get(PROGRAM_ID))) {
      const p = buildSeedProgram(t);
      await create("programs", p);
    }
    await db.meta.put({ key: "bootstrap:v1", value: t });
  }
  // Always top up the exercise library: new seed exercises (or a device that
  // bootstrapped before the library existed) get any missing ids.
  const existing = new Set((await db.exercises.toCollection().primaryKeys()) as string[]);
  for (const ex of buildSeedExercises(nowIso())) {
    if (!existing.has(ex.id)) await create("exercises", ex);
  }
}
