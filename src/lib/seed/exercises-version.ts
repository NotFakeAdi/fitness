/**
 * Tiny description of the built-in exercise library, so app start can tell
 * whether the (large) seed module in ./exercises needs loading at all.
 *
 * Keep in step with ./exercises: src/lib/exercises/seed.test.ts fails when the
 * seed's ids change and these constants were not updated (it prints the new
 * values).
 */

/** Number of built-in exercises. */
export const SEED_EXERCISE_COUNT = 113;

/** `${count}-${fnv1a(ids joined by ",")}` over the seed ids in library order. */
export const SEED_EXERCISES_VERSION = "113-2bc0b3f6";

/** meta key holding the SEED_EXERCISES_VERSION this device was last topped up with. */
export const SEED_EXERCISES_META_KEY = "seed:exercises";

/** Version string for a list of seed ids (FNV-1a, 32 bit). */
export function seedExercisesVersion(ids: readonly string[]): string {
  let h = 0x811c9dc5;
  const s = ids.join(",");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${ids.length}-${h.toString(16).padStart(8, "0")}`;
}
