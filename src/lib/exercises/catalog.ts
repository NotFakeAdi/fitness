import type { Equipment, Exercise, LoadType, MovementPattern, Muscle } from "../types";

/**
 * Reference lists, labels, search and filtering for the exercise library.
 * Pure functions only, so the library page, the picker and tests share them.
 */

export const MEDIA_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

/** Start and finish image URLs for a free-exercise-db id, or null when there is no media. */
export function mediaUrls(mediaId: string | null | undefined): { start: string; finish: string } | null {
  if (!mediaId) return null;
  const base = MEDIA_BASE + encodeURIComponent(mediaId);
  return { start: `${base}/0.jpg`, finish: `${base}/1.jpg` };
}

export const MUSCLES: Muscle[] = [
  "chest", "front delts", "side delts", "rear delts", "triceps", "biceps", "forearms",
  "lats", "upper back", "traps", "lower back", "abs", "obliques",
  "quads", "hamstrings", "glutes", "adductors", "abductors", "calves",
];

export type MuscleGroup = "chest" | "shoulders" | "back" | "arms" | "legs" | "core";

export const MUSCLE_GROUPS: { value: MuscleGroup; label: string; muscles: Muscle[] }[] = [
  { value: "chest", label: "Chest", muscles: ["chest"] },
  { value: "shoulders", label: "Shoulders", muscles: ["front delts", "side delts", "rear delts"] },
  { value: "back", label: "Back", muscles: ["lats", "upper back", "traps", "lower back"] },
  { value: "arms", label: "Arms", muscles: ["biceps", "triceps", "forearms"] },
  { value: "legs", label: "Legs", muscles: ["quads", "hamstrings", "glutes", "adductors", "abductors", "calves"] },
  { value: "core", label: "Core", muscles: ["abs", "obliques"] },
];

export const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: "barbell", label: "Barbell" },
  { value: "dumbbell", label: "Dumbbell" },
  { value: "cable", label: "Cable" },
  { value: "machine", label: "Machine" },
  { value: "smith", label: "Smith machine" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "assisted machine", label: "Assisted machine" },
  { value: "other", label: "Other" },
];

export const PATTERNS: { value: MovementPattern; label: string }[] = [
  { value: "horizontal push", label: "Horizontal push" },
  { value: "vertical push", label: "Vertical push" },
  { value: "horizontal pull", label: "Horizontal pull" },
  { value: "vertical pull", label: "Vertical pull" },
  { value: "squat", label: "Squat" },
  { value: "hinge", label: "Hinge" },
  { value: "lunge", label: "Lunge" },
  { value: "isolation", label: "Isolation" },
  { value: "core", label: "Core" },
  { value: "carry", label: "Carry" },
  { value: "cardio", label: "Cardio" },
];

export const LOAD_TYPES: { value: LoadType; label: string; hint: string }[] = [
  { value: "weight", label: "Weight", hint: "Normal external load in kg" },
  { value: "plates", label: "Plates only", hint: "Smith machine: log plate weight, bar weight unknown" },
  { value: "assisted", label: "Assisted", hint: "Assistance in kg: less is harder" },
  { value: "bodyweight", label: "Bodyweight", hint: "Reps only, optional added load" },
];

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const equipmentLabel = (e: Equipment) => EQUIPMENT.find((x) => x.value === e)?.label ?? cap(e);
export const patternLabel = (p: MovementPattern) => PATTERNS.find((x) => x.value === p)?.label ?? cap(p);
export const loadTypeLabel = (l: LoadType) => LOAD_TYPES.find((x) => x.value === l)?.label ?? cap(l);

export function groupOfMuscle(m: Muscle): MuscleGroup {
  return MUSCLE_GROUPS.find((g) => g.muscles.includes(m))?.value ?? "core";
}

// ------------------------------------------------------------------ search

/** Lowercase, strip accents and punctuation, collapse spaces: "Pull-Up" -> "pull up". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ABBREV: Record<string, string> = { db: "dumbbell", bb: "barbell", ohp: "overhead press", rdl: "romanian deadlift" };

/**
 * Relevance of an exercise for a query (0 = no match). Every query word must
 * appear in the name or an alias. Name-prefix matches rank highest.
 */
export function searchScore(ex: Pick<Exercise, "name" | "aliases">, query: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const name = normalize(ex.name);
  const hay = [name, ...ex.aliases.map(normalize)];
  const words = q.split(" ");
  const wordHit = (w: string) => hay.some((h) => h.includes(w) || (ABBREV[w] ? h.includes(ABBREV[w]) : false));
  if (!words.every(wordHit)) return 0;
  if (name === q) return 100;
  if (name.startsWith(q)) return 80;
  if (hay.some((h) => h === q)) return 70;
  if (name.includes(q)) return 60;
  if (hay.some((h) => h.startsWith(q))) return 50;
  if (hay.some((h) => h.includes(q))) return 40;
  return 20;
}

export interface ExerciseFilters {
  query: string;
  group: MuscleGroup | "all";
  equipment: Equipment | "all";
  category: "all" | "compound" | "isolation";
  pattern: MovementPattern | "all";
  inProgramme: boolean;
  customOnly?: boolean;
}

export const DEFAULT_FILTERS: ExerciseFilters = {
  query: "", group: "all", equipment: "all", category: "all", pattern: "all", inProgramme: false, customOnly: false,
};

export function worksGroup(ex: Pick<Exercise, "primaryMuscles" | "secondaryMuscles">, group: MuscleGroup, includeSecondary = false) {
  const muscles = MUSCLE_GROUPS.find((g) => g.value === group)?.muscles ?? [];
  return ex.primaryMuscles.some((m) => muscles.includes(m)) || (includeSecondary && ex.secondaryMuscles.some((m) => muscles.includes(m)));
}

/** Filter and order: relevance when searching, otherwise programme first then A–Z. */
export function filterExercises<E extends Exercise>(list: E[], f: ExerciseFilters, programmeIds: Set<string> = new Set()): E[] {
  const scored: { ex: E; score: number }[] = [];
  for (const ex of list) {
    if (ex.deletedAt) continue;
    if (f.group !== "all" && !worksGroup(ex, f.group)) continue;
    if (f.equipment !== "all" && ex.equipment !== f.equipment) continue;
    if (f.category !== "all" && ex.category !== f.category) continue;
    if (f.pattern !== "all" && ex.pattern !== f.pattern) continue;
    if (f.inProgramme && !programmeIds.has(ex.id)) continue;
    if (f.customOnly && !ex.isCustom) continue;
    const score = searchScore(ex, f.query);
    if (score <= 0) continue;
    scored.push({ ex, score });
  }
  scored.sort((a, b) => b.score - a.score || a.ex.name.localeCompare(b.ex.name));
  return scored.map((s) => s.ex);
}

export function activeFilterCount(f: ExerciseFilters) {
  return [f.group !== "all", f.equipment !== "all", f.category !== "all", f.pattern !== "all", f.inProgramme, !!f.customOnly].filter(Boolean).length;
}

/** Two-letter monogram for fallback tiles: "Barbell Row" -> "BR". */
export function monogram(name: string): string {
  const words = normalize(name).split(" ").filter((w) => w && !/^\d/.test(w));
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** Resolve a variation entry (library id or free-text name) to an exercise. */
export function resolveVariation<E extends Pick<Exercise, "id" | "name" | "deletedAt">>(v: string, byId: Map<string, E>, list: E[]): E | null {
  const hit = byId.get(v);
  if (hit && !hit.deletedAt) return hit;
  const n = normalize(v);
  return list.find((e) => !e.deletedAt && normalize(e.name) === n) ?? null;
}
