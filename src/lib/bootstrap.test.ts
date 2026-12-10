import { beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "./db";
import { ensureSeedExercises } from "./bootstrap";
import { repo } from "./repo";
import { buildSeedExercises } from "./seed/exercises";
import { SEED_EXERCISE_COUNT, SEED_EXERCISES_META_KEY, SEED_EXERCISES_VERSION } from "./seed/exercises-version";

let dbn = 0;
beforeEach(() => {
  __setDb(new FitnessDB(`test-bootstrap-${++dbn}`));
});

describe("lazy exercise seeding", () => {
  it("seeds every built-in exercise on a fresh device and records the version", async () => {
    expect(await ensureSeedExercises()).toBe(true);
    expect(await getDb().exercises.count()).toBe(SEED_EXERCISE_COUNT);
    expect((await getDb().meta.get(SEED_EXERCISES_META_KEY))?.value).toBe(SEED_EXERCISES_VERSION);
  });

  it("skips loading the seed when the version matches and the table is full", async () => {
    await ensureSeedExercises();
    const outbox = await getDb().outbox.count();
    expect(await ensureSeedExercises()).toBe(false);
    expect(await getDb().outbox.count()).toBe(outbox);
  });

  it("tops up only missing ids when the stored version is outdated", async () => {
    const seed = buildSeedExercises(new Date().toISOString());
    // A device seeded by an older library: some exercises, one of them edited by the user.
    for (const ex of seed.slice(0, 10)) await repo.create("exercises", ex);
    await repo.update("exercises", seed[0].id, { name: "My squat" });
    await getDb().meta.put({ key: SEED_EXERCISES_META_KEY, value: "old" });
    expect(await ensureSeedExercises()).toBe(true);
    expect(await getDb().exercises.count()).toBe(SEED_EXERCISE_COUNT);
    expect((await getDb().exercises.get(seed[0].id))!.name).toBe("My squat");
    expect((await getDb().meta.get(SEED_EXERCISES_META_KEY))?.value).toBe(SEED_EXERCISES_VERSION);
  });

  it("re-checks when rows are missing even with a current marker", async () => {
    await getDb().meta.put({ key: SEED_EXERCISES_META_KEY, value: SEED_EXERCISES_VERSION });
    expect(await ensureSeedExercises()).toBe(true);
    expect(await getDb().exercises.count()).toBe(SEED_EXERCISE_COUNT);
  });
});
