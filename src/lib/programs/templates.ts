import type { DateKey, ID, Program, ProgramDay, ProgramExercise } from "../types";

/**
 * Ready-made, generic training splits (pure data + a pure builder).
 *
 * - Built only from exercise ids in the seed library (lib/seed/exercises.ts); a unit test checks every id.
 * - No start weights anywhere: week 1 is calibration, the first sessions set the working weights.
 * - Rest days are normal steps in the rotation (lib/training/rotation.ts), placed where the split
 *   wants a break. Two rests in a row are collapsed into one: the rotation is only a suggestion,
 *   so starting the next session after an extra day off is always fine.
 */

export type TemplateLevel = "Beginner" | "Beginner–Intermediate" | "Intermediate" | "All levels";

export interface ProgramTemplate {
  id: string;
  name: string;
  description: string;
  /** Lifting days per week this template suits (shown under these choices in the picker). */
  daysPerWeek: number[];
  level: TemplateLevel;
  days: TemplateDay[];
}

export interface TemplateDay {
  name: string;
  focus: string;
  kind: "lift" | "rest";
  notes?: string;
  exercises: TemplateExercise[];
}

/** A programme exercise without ids and with no start weights. */
export type TemplateExercise = Omit<ProgramExercise, "id" | "startWeight" | "backoffStartWeight">;

// ------------------------------------------------------------------ builders

interface MainOpts {
  /** Back-off rep range; defaults to the top-set range + 2 reps. */
  bo?: [number, number];
  backoffSets?: number;
  /** kg per progression step; null = next available load (dumbbells, cable pins). Default 2.5. */
  increment?: number | null;
  restSec?: number;
  notes?: string;
}

/** Main lift: one top set at ~2 RIR plus back-off sets ~10% lighter. */
function main(exerciseId: string, repMin: number, repMax: number, o: MainOpts = {}): TemplateExercise {
  const [boMin, boMax] = o.bo ?? [repMin + 2, repMax + 2];
  return {
    exerciseId, role: "main", progression: "topset", sets: 1, repMin, repMax,
    backoffSets: o.backoffSets ?? 2, backoffRepMin: boMin, backoffRepMax: boMax,
    targetRir: 2, increment: o.increment === undefined ? 2.5 : o.increment, restSec: o.restSec ?? 180,
    perSide: false, notes: o.notes ?? "",
  };
}

interface AccOpts {
  rir?: number;
  restSec?: number | null;
  perSide?: boolean;
  /** Bodyweight moves: reps only. */
  bodyweight?: boolean;
  notes?: string;
}

/** Accessory: same weight on all sets, double progression. */
function acc(exerciseId: string, sets: number, repMin: number, repMax: number, o: AccOpts = {}): TemplateExercise {
  return {
    exerciseId, role: "accessory", progression: o.bodyweight ? "none" : "double", sets, repMin, repMax,
    backoffSets: null, backoffRepMin: null, backoffRepMax: null,
    targetRir: o.rir ?? 2, increment: null, restSec: o.restSec ?? null,
    perSide: o.perSide ?? false, notes: o.notes ?? "",
  };
}

/** Compound accessory: a little more rest. */
const comp = (exerciseId: string, sets: number, repMin: number, repMax: number, o: AccOpts = {}) =>
  acc(exerciseId, sets, repMin, repMax, { restSec: 120, ...o });

/** Isolation accessory: taken a little closer to failure. */
const iso = (exerciseId: string, sets: number, repMin: number, repMax: number, o: AccOpts = {}) =>
  acc(exerciseId, sets, repMin, repMax, { rir: 1.5, ...o });

const lift = (name: string, focus: string, exercises: TemplateExercise[], notes = ""): TemplateDay => ({ name, focus, kind: "lift", exercises, notes });

const REST_NOTES = "No lifting. An easy walk and a few minutes of mobility are fine.";
const rest = (): TemplateDay => ({ name: "Rest", focus: "Recovery", kind: "rest", exercises: [], notes: REST_NOTES });

const DB = { increment: null } as const;

// ------------------------------------------------------------------ templates

export const PROGRAM_TEMPLATES: ProgramTemplate[] = [
  {
    id: "full-body-ab",
    name: "Full Body A/B",
    description: "Two full-body sessions you alternate, with a rest day after each. Simple, and every muscle gets trained each session.",
    daysPerWeek: [2, 3],
    level: "Beginner",
    days: [
      lift("Full Body A", "Squat & bench", [
        main("back-squat", 5, 8),
        main("barbell-bench-press", 5, 8),
        comp("seated-cable-row", 3, 8, 12),
        iso("lying-leg-curl", 2, 10, 15),
        iso("db-lateral-raise", 3, 12, 20),
        iso("triceps-pushdown", 2, 10, 15),
      ]),
      rest(),
      lift("Full Body B", "Hinge & press", [
        main("barbell-rdl", 6, 10),
        main("overhead-press", 5, 8),
        comp("lat-pulldown", 3, 8, 12),
        comp("leg-press", 3, 10, 15),
        iso("db-curl", 2, 10, 15),
        acc("cable-crunch", 3, 10, 15),
      ]),
      rest(),
    ],
  },
  {
    id: "full-body-3x",
    name: "Full Body ×3",
    description: "Three different full-body sessions a week, each followed by a rest day. Good frequency without long sessions.",
    daysPerWeek: [3],
    level: "Beginner–Intermediate",
    days: [
      lift("Full Body A", "Squat", [
        main("back-squat", 5, 8),
        main("barbell-bench-press", 5, 8),
        comp("barbell-row", 3, 8, 12),
        iso("lying-leg-curl", 2, 10, 15),
        iso("db-lateral-raise", 3, 12, 20),
        acc("cable-crunch", 3, 10, 15),
      ]),
      rest(),
      lift("Full Body B", "Deadlift", [
        main("deadlift", 4, 6, { bo: [5, 8] }),
        main("overhead-press", 5, 8),
        comp("lat-pulldown", 3, 8, 12),
        comp("bulgarian-split-squat", 2, 8, 12, { perSide: true }),
        iso("incline-db-curl", 2, 10, 15),
        iso("triceps-pushdown", 2, 10, 15),
      ]),
      rest(),
      lift("Full Body C", "Incline press", [
        main("incline-db-press", 6, 10, DB),
        comp("leg-press", 3, 10, 15),
        comp("one-arm-db-row", 3, 8, 12, { perSide: true }),
        iso("seated-leg-curl", 2, 10, 15),
        iso("cable-lateral-raise", 3, 12, 20),
        acc("hanging-leg-raise", 3, 8, 15, { bodyweight: true }),
      ]),
      rest(),
    ],
  },
  {
    id: "ppl-3",
    name: "Push / Pull / Legs",
    description: "Each muscle group once a week: push, pull and legs with a rest day between. A classic, easy-to-follow split.",
    daysPerWeek: [3],
    level: "All levels",
    days: [
      lift("Push", "Chest, shoulders, triceps", [
        main("barbell-bench-press", 5, 8),
        comp("incline-db-press", 3, 8, 12),
        iso("db-lateral-raise", 3, 12, 20),
        iso("cable-fly", 2, 10, 15),
        iso("triceps-pushdown", 3, 10, 15),
        iso("overhead-triceps-extension", 2, 10, 15),
      ]),
      rest(),
      lift("Pull", "Back, rear delts, biceps", [
        main("barbell-row", 6, 10),
        comp("lat-pulldown", 3, 8, 12),
        comp("seated-cable-row", 2, 8, 12),
        iso("face-pull", 3, 12, 20),
        iso("ez-bar-curl", 3, 8, 12),
        iso("hammer-curl", 2, 10, 15),
      ]),
      rest(),
      lift("Legs", "Quads, hamstrings, calves", [
        main("back-squat", 5, 8),
        comp("barbell-rdl", 3, 8, 10),
        comp("leg-press", 3, 10, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 4, 10, 15),
        acc("cable-crunch", 3, 10, 15),
      ]),
      rest(),
    ],
  },
  {
    id: "upper-lower-4",
    name: "Upper / Lower",
    description: "Upper body and lower body twice a week each. A balanced split with plenty of recovery.",
    daysPerWeek: [4],
    level: "Intermediate",
    days: [
      lift("Upper A", "Bench & row", [
        main("barbell-bench-press", 5, 8),
        main("barbell-row", 6, 10),
        comp("db-shoulder-press", 2, 8, 12),
        comp("lat-pulldown", 3, 8, 12),
        iso("db-lateral-raise", 3, 12, 20),
        iso("ez-bar-curl", 2, 10, 15),
        iso("triceps-pushdown", 2, 10, 15),
      ]),
      lift("Lower A", "Squat", [
        main("back-squat", 5, 8),
        comp("barbell-rdl", 3, 8, 10),
        iso("leg-extension", 3, 10, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 4, 10, 15),
      ]),
      rest(),
      lift("Upper B", "Overhead press & pulldown", [
        main("overhead-press", 5, 8),
        comp("incline-db-press", 3, 8, 12),
        comp("chest-supported-row", 3, 8, 12),
        comp("neutral-grip-pulldown", 3, 8, 12),
        iso("face-pull", 2, 12, 20),
        iso("incline-db-curl", 2, 10, 15),
        iso("overhead-triceps-extension", 2, 10, 15),
      ]),
      lift("Lower B", "Deadlift", [
        main("deadlift", 4, 6, { bo: [5, 8] }),
        comp("leg-press", 3, 10, 15),
        comp("bulgarian-split-squat", 2, 8, 12, { perSide: true }),
        iso("seated-leg-curl", 3, 10, 15),
        iso("seated-calf-raise", 4, 10, 15),
        acc("hanging-leg-raise", 3, 8, 15, { bodyweight: true }),
      ]),
      rest(),
    ],
  },
  {
    id: "phul-4",
    name: "Power / Hypertrophy Upper-Lower",
    description: "PHUL-style: two heavy power days for strength, two higher-rep days for size. For lifters who want both.",
    daysPerWeek: [4],
    level: "Intermediate",
    days: [
      lift("Upper Power", "Heavy bench & row", [
        main("barbell-bench-press", 3, 5, { bo: [5, 8] }),
        main("barbell-row", 3, 5, { bo: [5, 8] }),
        comp("overhead-press", 3, 6, 8, { restSec: 150 }),
        comp("lat-pulldown", 3, 6, 10),
        iso("barbell-curl", 2, 6, 10),
        iso("skull-crusher", 2, 6, 10),
      ]),
      lift("Lower Power", "Heavy squat & deadlift", [
        main("back-squat", 3, 5, { bo: [5, 8], restSec: 210 }),
        main("deadlift", 3, 5, { bo: [5, 8], backoffSets: 1, restSec: 210 }),
        comp("leg-press", 3, 8, 12),
        iso("lying-leg-curl", 3, 6, 10),
        iso("standing-calf-raise", 4, 6, 10),
      ]),
      rest(),
      lift("Upper Hypertrophy", "Volume upper", [
        comp("incline-db-press", 4, 8, 12),
        iso("cable-fly", 3, 12, 15),
        comp("seated-cable-row", 4, 8, 12),
        comp("one-arm-db-row", 3, 10, 12, { perSide: true }),
        iso("db-lateral-raise", 3, 12, 20),
        iso("incline-db-curl", 3, 10, 15),
        iso("rope-pushdown", 3, 10, 15),
      ]),
      lift("Lower Hypertrophy", "Volume lower", [
        comp("bulgarian-split-squat", 3, 8, 12, { perSide: true }),
        comp("leg-press", 3, 10, 15),
        iso("leg-extension", 3, 12, 15),
        iso("seated-leg-curl", 3, 10, 15),
        comp("barbell-hip-thrust", 3, 8, 12),
        iso("seated-calf-raise", 4, 10, 15),
      ]),
      rest(),
    ],
  },
  {
    id: "bro-split-5",
    name: "Classic Bro Split",
    description: "One muscle group per day: chest, back, shoulders, legs, arms. Lots of volume for each muscle, once a week.",
    daysPerWeek: [5],
    level: "Intermediate",
    days: [
      lift("Chest", "Chest", [
        main("barbell-bench-press", 6, 10),
        comp("incline-db-press", 3, 8, 12),
        comp("machine-chest-press", 3, 10, 12),
        iso("cable-fly", 3, 12, 15),
        iso("pec-deck", 2, 12, 15),
      ]),
      lift("Back", "Back", [
        main("barbell-row", 6, 10),
        comp("lat-pulldown", 3, 8, 12),
        comp("seated-cable-row", 3, 8, 12),
        comp("one-arm-db-row", 2, 10, 12, { perSide: true }),
        iso("straight-arm-pulldown", 2, 12, 15),
        acc("barbell-shrug", 3, 10, 15),
      ]),
      lift("Shoulders", "Shoulders", [
        main("overhead-press", 6, 10),
        comp("arnold-press", 3, 8, 12),
        iso("db-lateral-raise", 4, 12, 20),
        iso("reverse-pec-deck", 3, 12, 20),
        iso("face-pull", 2, 12, 20),
        acc("db-shrug", 3, 10, 15),
      ]),
      lift("Legs", "Legs", [
        main("back-squat", 6, 10),
        comp("leg-press", 3, 10, 15),
        comp("barbell-rdl", 3, 8, 10),
        iso("leg-extension", 3, 12, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 4, 10, 15),
      ]),
      lift("Arms", "Biceps & triceps", [
        main("close-grip-bench-press", 6, 10),
        iso("barbell-curl", 3, 8, 12),
        iso("skull-crusher", 3, 8, 12),
        iso("incline-db-curl", 3, 10, 12),
        iso("rope-pushdown", 3, 10, 15),
        iso("hammer-curl", 2, 10, 15),
      ]),
      rest(),
    ],
  },
  {
    id: "upper-lower-ppl-5",
    name: "Upper / Lower + PPL",
    description: "Upper and lower early in the week, then push, pull and legs. Every muscle twice a week in five sessions.",
    daysPerWeek: [5],
    level: "Intermediate",
    days: [
      lift("Upper", "Bench & row", [
        main("barbell-bench-press", 5, 8),
        main("barbell-row", 6, 10),
        comp("db-shoulder-press", 2, 8, 12),
        comp("lat-pulldown", 3, 8, 12),
        iso("db-lateral-raise", 2, 12, 20),
        iso("ez-bar-curl", 2, 10, 12),
        iso("triceps-pushdown", 2, 10, 15),
      ]),
      lift("Lower", "Squat", [
        main("back-squat", 5, 8),
        comp("barbell-rdl", 3, 8, 10),
        iso("leg-extension", 2, 12, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 3, 10, 15),
      ]),
      rest(),
      lift("Push", "Chest, shoulders, triceps", [
        main("overhead-press", 6, 10),
        comp("incline-db-press", 3, 8, 12),
        iso("cable-fly", 3, 12, 15),
        iso("cable-lateral-raise", 3, 12, 20),
        iso("overhead-triceps-extension", 3, 10, 15),
      ]),
      lift("Pull", "Back, rear delts, biceps", [
        comp("seated-cable-row", 3, 8, 12),
        comp("neutral-grip-pulldown", 3, 8, 12),
        iso("face-pull", 3, 12, 20),
        iso("reverse-pec-deck", 2, 12, 20),
        iso("incline-db-curl", 3, 10, 12),
        iso("hammer-curl", 2, 10, 15),
      ]),
      lift("Legs", "Quads, glutes, hamstrings", [
        comp("leg-press", 4, 8, 12),
        comp("bulgarian-split-squat", 3, 8, 12, { perSide: true }),
        iso("seated-leg-curl", 3, 10, 15),
        comp("barbell-hip-thrust", 3, 8, 12),
        iso("seated-calf-raise", 4, 10, 15),
        acc("cable-crunch", 3, 10, 15),
      ]),
      rest(),
    ],
  },
  {
    id: "ppl-6",
    name: "Push / Pull / Legs ×2",
    description: "Push, pull and legs twice a week with one rest day. High frequency and volume for experienced lifters.",
    daysPerWeek: [6],
    level: "Intermediate",
    days: [
      lift("Push A", "Chest", [
        main("barbell-bench-press", 5, 8),
        comp("incline-db-press", 3, 8, 12),
        iso("db-lateral-raise", 4, 12, 20),
        iso("cable-fly", 2, 12, 15),
        iso("triceps-pushdown", 3, 10, 15),
      ]),
      lift("Pull A", "Rows", [
        main("barbell-row", 6, 10),
        comp("lat-pulldown", 3, 8, 12),
        iso("face-pull", 3, 12, 20),
        iso("ez-bar-curl", 3, 8, 12),
        iso("hammer-curl", 2, 10, 15),
      ]),
      lift("Legs A", "Quads", [
        main("back-squat", 5, 8),
        comp("leg-press", 3, 10, 15),
        iso("leg-extension", 3, 12, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 4, 10, 15),
      ]),
      lift("Push B", "Shoulders", [
        main("overhead-press", 5, 8),
        comp("db-bench-press", 3, 8, 12),
        iso("pec-deck", 3, 12, 15),
        iso("cable-lateral-raise", 3, 12, 20),
        iso("overhead-triceps-extension", 3, 10, 15),
      ]),
      lift("Pull B", "Lats", [
        main("lat-pulldown", 6, 10, DB),
        comp("chest-supported-row", 3, 8, 12),
        iso("reverse-pec-deck", 3, 12, 20),
        iso("incline-db-curl", 3, 10, 12),
        acc("barbell-shrug", 2, 10, 15),
      ]),
      lift("Legs B", "Hamstrings & glutes", [
        main("barbell-rdl", 6, 10),
        comp("bulgarian-split-squat", 3, 8, 12, { perSide: true }),
        iso("seated-leg-curl", 3, 10, 15),
        comp("barbell-hip-thrust", 3, 8, 12),
        iso("seated-calf-raise", 4, 10, 15),
        acc("hanging-leg-raise", 3, 8, 15, { bodyweight: true }),
      ]),
      rest(),
    ],
  },
  {
    id: "arnold-6",
    name: "Arnold Split",
    description: "Chest & back, shoulders & arms, legs, twice a week. The golden-era split, built on antagonist pairings.",
    daysPerWeek: [6],
    level: "Intermediate",
    days: [
      lift("Chest & Back A", "Bench & row", [
        main("barbell-bench-press", 6, 10),
        main("barbell-row", 6, 10),
        comp("incline-db-press", 3, 8, 12),
        comp("lat-pulldown", 3, 8, 12),
        iso("db-pullover", 2, 10, 15),
        iso("cable-fly", 2, 12, 15),
      ]),
      lift("Shoulders & Arms A", "Overhead press", [
        main("overhead-press", 6, 10),
        iso("db-lateral-raise", 4, 12, 20),
        iso("barbell-curl", 3, 8, 12),
        iso("skull-crusher", 3, 8, 12),
        iso("hammer-curl", 2, 10, 15),
        iso("rope-pushdown", 2, 10, 15),
      ]),
      lift("Legs A", "Squat", [
        main("back-squat", 5, 8),
        comp("barbell-rdl", 3, 8, 10),
        iso("leg-extension", 3, 12, 15),
        iso("lying-leg-curl", 3, 10, 15),
        iso("standing-calf-raise", 4, 10, 15),
        acc("cable-crunch", 3, 10, 15),
      ]),
      lift("Chest & Back B", "Incline & pulldown", [
        main("incline-barbell-press", 6, 10),
        comp("chest-supported-row", 3, 8, 12),
        comp("db-bench-press", 3, 8, 12),
        comp("neutral-grip-pulldown", 3, 8, 12),
        iso("pec-deck", 2, 12, 15),
        iso("straight-arm-pulldown", 2, 12, 15),
      ]),
      lift("Shoulders & Arms B", "Dumbbell shoulders", [
        comp("arnold-press", 3, 8, 12),
        iso("cable-lateral-raise", 3, 12, 20),
        iso("reverse-pec-deck", 3, 12, 20),
        iso("preacher-curl", 3, 8, 12),
        iso("overhead-triceps-extension", 3, 10, 15),
        iso("incline-db-curl", 2, 10, 12),
        iso("triceps-pushdown", 2, 10, 15),
      ]),
      lift("Legs B", "Deadlift", [
        main("deadlift", 4, 6, { bo: [5, 8] }),
        comp("leg-press", 3, 10, 15),
        comp("walking-lunge", 2, 10, 12, { perSide: true }),
        iso("seated-leg-curl", 3, 10, 15),
        iso("seated-calf-raise", 4, 10, 15),
        acc("hanging-leg-raise", 3, 8, 15, { bodyweight: true }),
      ]),
      rest(),
    ],
  },
];

/** Choices offered in the "how many days a week" step. */
export const DAYS_PER_WEEK_OPTIONS = [2, 3, 4, 5, 6] as const;

export function templatesForDays(days: number): ProgramTemplate[] {
  return PROGRAM_TEMPLATES.filter((t) => t.daysPerWeek.includes(days));
}

export function getTemplate(id: string): ProgramTemplate | undefined {
  return PROGRAM_TEMPLATES.find((t) => t.id === id);
}

/** Lifting days of a template, for previews. */
export const liftDayNames = (t: ProgramTemplate) => t.days.filter((d) => d.kind === "lift").map((d) => d.name);

// ------------------------------------------------------------------ programme records

export const DEFAULT_TEMPLATE_WEEKS = 8;

export type NewProgram = Omit<Program, "createdAt" | "updatedAt" | "deletedAt" | "rev">;

export interface BuildOpts {
  startDate: DateKey;
  /** Block length in weeks; the last week is the planned deload. Default 8. */
  weeks?: number;
  /** Id source (tests pass a counter). */
  newId?: () => ID;
}

const defaultId = () => crypto.randomUUID();

function templateRules(weeks: number): string[] {
  return [
    "Rotation: do the sessions in order. If you miss a day, do the next session in order. Never two sessions in one day.",
    "Rest days are part of the rotation: log them, or simply start the next session when you are ready.",
    "Main lifts: one top set at ~2 RIR, then back-off sets ~10% lighter.",
    "Top set reaches the top of its range at 2+ RIR: add load next time. In range: same load, beat the reps. Below range twice: take the top set 5–10% lighter.",
    "Accessories: same weight on all sets. When every set hits the top of the range, move to the next available load.",
    "Week 1 is calibration: there are no start weights yet. Stop every set at ~3 RIR; these sessions set your working weights.",
    `Week ${weeks} is the planned deload. Deload earlier if 2 warning signs show for 2 weeks running: falling reps, rising effort, poor sleep or energy.`,
    "Rest: main lifts 3–4 min, compound accessories 2 min, isolation 60–90 s.",
  ];
}

/** A programme record (not yet saved) built from a template. Pure. */
export function buildProgramFromTemplate(template: ProgramTemplate, opts: BuildOpts): NewProgram {
  const newId = opts.newId ?? defaultId;
  const weeks = Math.max(1, Math.round(opts.weeks ?? DEFAULT_TEMPLATE_WEEKS));
  const days: ProgramDay[] = template.days.map((d, order) => ({
    id: newId(),
    order,
    name: d.name,
    focus: d.focus,
    kind: d.kind,
    notes: d.notes ?? "",
    exercises: d.exercises.map((e) => ({ ...e, id: newId(), startWeight: null, backoffStartWeight: null })),
  }));
  return {
    id: newId(),
    name: template.name,
    startDate: opts.startDate,
    weeks,
    calibrationWeeks: [1],
    deloadWeek: weeks,
    active: true,
    days,
    rules: templateRules(weeks),
    source: `${template.name} template`,
    changelog: [],
  };
}

/** An empty programme the user builds in the programme editor. Pure. */
export function buildCustomProgram(opts: BuildOpts): NewProgram {
  const newId = opts.newId ?? defaultId;
  const weeks = Math.max(1, Math.round(opts.weeks ?? DEFAULT_TEMPLATE_WEEKS));
  return {
    id: newId(),
    name: "My programme",
    startDate: opts.startDate,
    weeks,
    calibrationWeeks: [1],
    deloadWeek: weeks,
    active: true,
    days: [{ id: newId(), order: 0, name: "Day 1", focus: "", kind: "lift", notes: "", exercises: [] }],
    rules: templateRules(weeks),
    source: "Custom programme",
    changelog: [],
  };
}

/**
 * New block length. A deload that was the last week stays the last week, a deload past the end
 * moves to the last week, and calibration weeks past the end are dropped. Pure.
 */
export function resizeBlock(p: Pick<Program, "weeks" | "deloadWeek" | "calibrationWeeks">, weeks: number): Pick<Program, "weeks" | "deloadWeek" | "calibrationWeeks"> {
  const w = Math.max(1, Math.round(weeks));
  return {
    weeks: w,
    deloadWeek: p.deloadWeek === p.weeks || p.deloadWeek > w ? w : p.deloadWeek,
    calibrationWeeks: p.calibrationWeeks.filter((x) => x <= w),
  };
}

/** A blank day for the programme editor. */
export function blankDay(kind: "lift" | "rest", order: number, newId: () => ID = defaultId): ProgramDay {
  return kind === "rest"
    ? { id: newId(), order, name: "Rest", focus: "Recovery", kind: "rest", notes: REST_NOTES, exercises: [] }
    : { id: newId(), order, name: `Day ${order + 1}`, focus: "", kind: "lift", notes: "", exercises: [] };
}
