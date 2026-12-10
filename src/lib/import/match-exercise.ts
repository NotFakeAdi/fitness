import { normalize } from "@/lib/exercises/catalog";
import type { NewRecord } from "@/lib/repo";
import type { Equipment, Exercise, LoadType, MovementPattern, Muscle } from "@/lib/types";

/**
 * Match an exercise name from another app (Hevy, Apple Health, ...) to the Dusk library.
 *
 *   matchExercise("Bench Press (Barbell)", exercises)  -> the Barbell Bench Press row
 *   matchExercise("Lat Pulldown (Cable)", exercises)   -> Lat Pulldown
 *   matchExercise("Zercher Squat", exercises)          -> null (create one with customExerciseFromName)
 *
 * Conservative on purpose: a wrong match silently mixes two lifts' history, a missed match only
 * adds a custom exercise the user can rename. Only exact name / alias matches count, after
 * normalising case, punctuation, plurals, abbreviations (db, bb, ohp, rdl) and the equipment
 * qualifier in brackets (Hevy style "Name (Equipment)"), which may sit before or after the name.
 */

type Matchable = Pick<Exercise, "id" | "name" | "aliases" | "equipment" | "loadType" | "deletedAt">;

// ------------------------------------------------------------------ normalising

const ABBREV: Record<string, string> = { db: "dumbbell", bb: "barbell", ohp: "overhead press", rdl: "romanian deadlift" };

/** Words joined so "Pull Up", "Pull-Up" and "Pullup" are the same. */
const JOINS: [RegExp, string][] = [
  [/\bpull (up|down)\b/g, "pull$1"],
  [/\bpush (up|down)\b/g, "push$1"],
  [/\bchin up\b/g, "chinup"],
  [/\bsit up\b/g, "situp"],
  [/\bstep up\b/g, "stepup"],
  [/\bpress down\b/g, "pressdown"],
  [/\bskull crusher\b/g, "skullcrusher"],
  [/\bdead bug\b/g, "deadbug"],
  [/\bez bar\b/g, "ezbar"],
  [/\bt bar\b/g, "tbar"],
  [/\bhex bar\b/g, "trap bar"],
];

function singular(w: string): string {
  if (w === "calves") return "calf";
  if (w === "flies" || w === "flyes" || w === "flye") return "fly";
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

/** Canonical form: "Bicep Curls (DB)" -> "bicep curl dumbbell". */
export function canonicalName(s: string): string {
  let t = normalize(s)
    .split(" ")
    .filter(Boolean)
    .map((w) => ABBREV[w] ?? w)
    .join(" ");
  t = t.split(" ").map((w) => (w === "ups" || w === "downs" ? w.slice(0, -1) : singular(w))).join(" ");
  for (const [re, to] of JOINS) t = t.replace(re, to);
  return t;
}

/** Order-independent signature of the words: "barbell bench press" == "bench press barbell". */
const tokenSig = (canon: string) => [...new Set(canon.split(" ").filter(Boolean))].sort().join(" ");

/** Split a trailing bracket: "Bench Press (Barbell)" -> { base: "Bench Press", qualifier: "Barbell" }. */
export function splitQualifier(name: string): { base: string; qualifier: string | null } {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name.trim());
  if (!m || !m[1].trim()) return { base: name.trim(), qualifier: null };
  return { base: m[1].trim(), qualifier: m[2].trim() || null };
}

// ------------------------------------------------------------------ equipment

/** Equipment named by a bracket qualifier or a word in the name. null = not stated. */
export function equipmentFromText(text: string): Equipment | null {
  const c = canonicalName(text);
  const has = (re: RegExp) => re.test(c);
  if (has(/\bsmith\b/)) return "smith";
  if (has(/\bassist(ed)?\b/)) return "assisted machine";
  if (has(/\b(barbell|ezbar|trap bar|landmine|tbar)\b/)) return "barbell";
  if (has(/\bdumbbell\b/)) return "dumbbell";
  if (has(/\b(cable|rope)\b/)) return "cable";
  if (has(/\b(machine|lever|plate loaded|sled)\b/)) return "machine";
  if (has(/\b(bodyweight|weighted)\b/)) return "bodyweight";
  if (has(/\b(band|kettlebell|plate|suspension|trx|medicine ball|sandbag)\b/)) return "other";
  return null;
}

function equipmentFits(ex: Matchable, want: Equipment | null): boolean {
  if (!want) return true;
  if (ex.equipment === want) return true;
  if (want === "bodyweight") return ex.loadType === "bodyweight";
  if (want === "assisted machine") return ex.loadType === "assisted";
  return false;
}

// ------------------------------------------------------------------ Hevy names that differ from ours

/** Canonical Hevy name -> seed exercise id, for common names the generic rules cannot reach. */
const KNOWN_RAW: Record<string, string> = {
  "incline bench press dumbbell": "incline-db-press",
  "incline bench press barbell": "incline-barbell-press",
  "incline bench press smith machine": "smith-incline-press",
  "bench press smith machine": "smith-bench-press",
  "squat smith machine": "smith-squat",
  "shoulder press machine": "machine-shoulder-press",
  "chest press machine": "machine-chest-press",
  "chest fly machine": "pec-deck",
  "chest fly dumbbell": "db-fly",
  "rear delt reverse fly machine": "reverse-pec-deck",
  "bicep curl barbell": "barbell-curl",
  "bicep curl cable": "cable-curl",
  "bicep curl ez bar": "ez-bar-curl",
  "bicep curl ezbar": "ez-bar-curl",
  "triceps rope pushdown": "rope-pushdown",
  "tricep rope pushdown": "rope-pushdown",
  "triceps pushdown": "triceps-pushdown",
  "tricep pushdown": "triceps-pushdown",
  "seated cable row v grip cable": "seated-cable-row",
  "lateral raise machine": "machine-lateral-raise",
  "bent over row barbell": "barbell-row",
  "dumbbell row": "one-arm-db-row",
  "squat barbell": "back-squat",
  "leg press machine": "leg-press",
  "romanian deadlift barbell": "barbell-rdl",
  "romanian deadlift dumbbell": "db-rdl",
  "hip thrust machine": "machine-hip-thrust",
  "calf raise standing": "standing-calf-raise",
  "standing calf raise machine": "standing-calf-raise",
  "seated calf raise machine": "seated-calf-raise",
  "crunch machine": "machine-crunch",
  "farmer walk": "farmers-walk",
  "treadmill incline walk": "incline-walk",
};

const KNOWN = new Map(Object.entries(KNOWN_RAW).map(([k, v]) => [canonicalName(k), v]));

// ------------------------------------------------------------------ matcher

interface Index<E extends Matchable> {
  byCanon: Map<string, E[]>;
  bySig: Map<string, E[]>;
  byId: Map<string, E>;
}

function buildIndex<E extends Matchable>(exercises: readonly E[]): Index<E> {
  const byCanon = new Map<string, E[]>();
  const bySig = new Map<string, E[]>();
  const byId = new Map<string, E>();
  const push = (m: Map<string, E[]>, k: string, e: E) => {
    if (!k) return;
    const list = m.get(k);
    if (!list) m.set(k, [e]);
    else if (!list.includes(e)) list.push(e);
  };
  // Names first so a name beats another exercise's alias.
  const live = exercises.filter((e) => !e.deletedAt);
  for (const e of live) {
    byId.set(e.id, e);
    const c = canonicalName(e.name);
    push(byCanon, c, e);
    push(bySig, tokenSig(c), e);
  }
  for (const e of live) {
    for (const a of e.aliases ?? []) {
      const c = canonicalName(a);
      push(byCanon, c, e);
      push(bySig, tokenSig(c), e);
    }
  }
  return { byCanon, bySig, byId };
}

function lookup<E extends Matchable>(idx: Index<E>, canon: string, want: Equipment | null): E | null {
  if (!canon) return null;
  const pick = (list: E[] | undefined) => list?.find((e) => equipmentFits(e, want)) ?? null;
  return pick(idx.byCanon.get(canon)) ?? pick(idx.bySig.get(tokenSig(canon)));
}

/** Build a reusable matcher (indexes the list once). */
export function createExerciseMatcher<E extends Matchable>(exercises: readonly E[]): (name: string) => E | null {
  const idx = buildIndex(exercises);
  return (name: string) => {
    const raw = name.trim();
    if (!raw) return null;
    const full = canonicalName(raw);
    // 1. The whole name, as written (also finds custom exercises created by an earlier import).
    const whole = lookup(idx, full, null);
    if (whole) return whole;
    // 2. Known name differences.
    const known = KNOWN.get(full);
    if (known && idx.byId.has(known)) return idx.byId.get(known)!;

    const { base, qualifier } = splitQualifier(raw);
    if (!qualifier) return null;
    const qEquip = equipmentFromText(qualifier);
    const b = canonicalName(base);
    const q = canonicalName(qualifier);
    // 3. Qualifier moved in front: "Bench Press (Barbell)" -> "barbell bench press".
    const front = lookup(idx, `${q} ${b}`, null);
    if (front) return front;
    // 4. The name without the qualifier, only when the equipment agrees (or the qualifier is not equipment).
    return lookup(idx, b, qEquip);
  };
}

/** Find the library exercise for a name from another app, or null when nothing matches confidently. */
export function matchExercise<E extends Matchable>(name: string, exercises: readonly E[]): E | null {
  return createExerciseMatcher(exercises)(name);
}

// ------------------------------------------------------------------ creating unmatched exercises

const CARDIO = /\b(run|running|jog|jogging|treadmill|walk|walking|cycling|cycle|bike|biking|elliptical|cross trainer|rowing machine|rower|swim|swimming|stair|stairmaster|stepper|hike|hiking|jump rope|skipping|spin)\b/;

/** Best guess of muscles from the name. [] when unsure (never invent). */
export function guessMuscles(name: string): Muscle[] {
  const c = canonicalName(name);
  const rules: [RegExp, Muscle[]][] = [
    [/\b(calf)\b/, ["calves"]],
    [/\bleg curl\b|\bhamstring\b|\bnordic\b/, ["hamstrings"]],
    [/\bleg extension\b|\bsissy\b/, ["quads"]],
    [/\b(romanian deadlift|stiff leg|good morning)\b/, ["hamstrings", "glutes"]],
    [/\bdeadlift\b/, ["hamstrings", "glutes", "lower back"]],
    [/\b(hip thrust|glute|bridge|abduct)/, ["glutes"]],
    [/\badduct/, ["adductors"]],
    [/\b(squat|leg press|lunge|stepup|split squat)\b/, ["quads", "glutes"]],
    [/\b(skullcrusher|tricep|pushdown|pressdown|kickback|dip)\b/, ["triceps"]],
    [/\b(curl)\b/, ["biceps"]],
    [/\b(lateral raise|side raise|upright row)\b/, ["side delts"]],
    [/\b(rear delt|reverse fly|face pull)\b/, ["rear delts"]],
    [/\b(shoulder press|overhead press|military press|arnold|front raise)\b/, ["front delts"]],
    [/\b(shrug)\b/, ["traps"]],
    [/\b(pulldown|pullup|chinup|pullover)\b/, ["lats"]],
    [/\brow\b/, ["upper back", "lats"]],
    [/\b(bench|chest|fly|pushup|pec)\b/, ["chest"]],
    [/\b(back extension|hyperextension)\b/, ["lower back"]],
    [/\b(twist|woodchop|oblique|side plank)\b/, ["obliques"]],
    [/\b(plank|crunch|situp|leg raise|ab|abs|rollout|deadbug|hollow|v up)\b/, ["abs"]],
  ];
  for (const [re, m] of rules) if (re.test(c)) return m;
  return [];
}

function guessPattern(c: string): MovementPattern {
  if (CARDIO.test(c)) return "cardio";
  if (/\b(carry|farmer|walk)\b/.test(c)) return "carry";
  if (/\b(plank|crunch|situp|leg raise|rollout|twist|woodchop|deadbug|pallof|hollow)\b/.test(c)) return "core";
  if (/\b(squat|leg press)\b/.test(c)) return "squat";
  if (/\b(lunge|split squat|stepup)\b/.test(c)) return "lunge";
  if (/\b(deadlift|good morning|hip thrust|bridge|swing|pull through)\b/.test(c)) return "hinge";
  if (/\b(pulldown|pullup|chinup)\b/.test(c)) return "vertical pull";
  if (/\brow\b/.test(c) && !/\bupright\b/.test(c)) return "horizontal pull";
  if (/\b(overhead press|shoulder press|military press|arnold|push press|handstand)\b/.test(c)) return "vertical push";
  if (/\b(bench|chest press|pushup|dip|floor press)\b/.test(c) && !/\btricep\b/.test(c)) return "horizontal push";
  return "isolation";
}

const COMPOUND = /\b(squat|deadlift|press|row|pullup|chinup|pulldown|dip|lunge|stepup|thrust|clean|snatch|jerk|pushup|carry|farmer)\b/;

/**
 * A new custom exercise for a name nothing matched. Equipment, category, pattern and muscles are
 * best guesses from the name; the exercise keeps the source name verbatim so the next import
 * matches it directly.
 */
export function customExerciseFromName(name: string): NewRecord<Exercise> {
  const { base, qualifier } = splitQualifier(name);
  const c = canonicalName(name);
  const cardio = CARDIO.test(canonicalName(base));
  const equipment: Equipment =
    (qualifier ? equipmentFromText(qualifier) : null) ??
    equipmentFromText(base) ??
    (cardio ? "other" : /\b(pullup|chinup|pushup|dip|plank|crunch|situp|leg raise|burpee|deadbug|hollow|inverted row)\b/.test(c) ? "bodyweight" : "other");
  const pattern = guessPattern(c);
  const loadType: LoadType =
    equipment === "assisted machine" ? "assisted" : equipment === "bodyweight" || pattern === "cardio" ? "bodyweight" : "weight";
  return {
    name: name.trim(),
    aliases: [],
    category: pattern !== "cardio" && pattern !== "core" && COMPOUND.test(c) ? "compound" : pattern === "cardio" ? "compound" : "isolation",
    pattern,
    primaryMuscles: pattern === "cardio" ? [] : guessMuscles(name),
    secondaryMuscles: [],
    equipment,
    loadType,
    mediaId: null,
    mediaNote: null,
    setup: [],
    instructions: [],
    mistakes: [],
    variations: [],
    isCustom: true,
  };
}
