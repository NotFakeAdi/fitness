import type { Program, ProgramDay, ProgramExercise } from "../types";

/**
 * Breeze's real programme, transcribed from the coach file
 * E:\Coach\athletes\breeze\program.md (PPL Powerbuilding, Block 1, started 2026-12-02).
 * Every exercise, set, rep range and starting load below comes from that file.
 * startWeight null = "no history: calibrate" in the source.
 *
 * Exercise IDs are stable slugs; lib/seed/exercises.ts must define every one.
 */

export const PROGRAM_ID = "program-ppl-block-1";

/** Gym inventory from E:\Coach\gym.md. */
export const GYM = {
  barKg: 20,
  platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  /** Dumbbells per hand: 1 kg, 2.5 kg steps to 25, then 30, 35, 40, 45. No 27.5 / 32.5. */
  dumbbellsKg: [1, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40, 45],
  smallestBarbellJumpKg: 2.5,
  notes: "Cable stacks have uneven increments: progress cables by the next pin. Smith bar weight unknown: log plates only.",
};

type PE = Omit<ProgramExercise, "id" | "backoffSets" | "backoffRepMin" | "backoffRepMax" | "backoffStartWeight" | "increment" | "restSec" | "perSide" | "notes" | "targetRir" | "startWeight"> &
  Partial<ProgramExercise>;

let n = 0;
function pe(p: PE): ProgramExercise {
  n += 1;
  return {
    id: `pe-${p.exerciseId}-${n}`,
    backoffSets: null,
    backoffRepMin: null,
    backoffRepMax: null,
    backoffStartWeight: null,
    increment: null,
    restSec: null,
    perSide: false,
    notes: "",
    targetRir: p.role === "main" ? 2 : 2,
    startWeight: null,
    ...p,
  };
}

const main = (exerciseId: string, repMin: number, repMax: number, boMin: number, boMax: number, start: number | null, boStart: number | null, increment: number | null, notes: string, restSec = 180): ProgramExercise =>
  pe({ exerciseId, role: "main", progression: "topset", sets: 1, repMin, repMax, backoffSets: 2, backoffRepMin: boMin, backoffRepMax: boMax, startWeight: start, backoffStartWeight: boStart, increment, targetRir: 2, notes, restSec });

const acc = (exerciseId: string, sets: number, repMin: number, repMax: number, rir: number, start: number | null, notes: string, extra: Partial<ProgramExercise> = {}): ProgramExercise =>
  pe({ exerciseId, role: "accessory", progression: "double", sets, repMin, repMax, targetRir: rir, startWeight: start, notes, ...extra });

const days: ProgramDay[] = [
  {
    id: "day-push-1", order: 0, name: "Push 1", focus: "Chest", kind: "lift", notes: "",
    exercises: [
      main("incline-db-press", 6, 10, 6, 10, 25, 22.5, null, "Per hand. Stay on 25 kg until 25 × 10 at 2+ RIR, then move to 30 kg (no 27.5 kg dumbbells). Expect 5–6 reps at 30; floor is 5. Back-offs use the dumbbell one step below the top set."),
      acc("db-bench-press", 2, 8, 12, 2, null, "No history: calibrate (start ~20 kg per hand). Deep stretch, controlled lowering.", { restSec: 120 }),
      acc("cable-fly", 3, 10, 15, 1.5, null, "Start on the 8.75–11.5 kg pin, the same pin on all sets."),
      acc("cable-lateral-raise", 4, 12, 20, 1.5, 3.75, "Move to the 4.38 kg pin when all 4 sets hit 20."),
      acc("overhead-triceps-extension", 3, 10, 15, 1.5, null, "Cable. No history: calibrate. Long-head stretch."),
      acc("triceps-pushdown", 2, 10, 15, 1, 21.25, "Start on the 21.25 kg pin."),
    ],
  },
  {
    id: "day-pull-1", order: 1, name: "Pull 1", focus: "Rows", kind: "lift", notes: "Easy cardio only today: a leg day follows.",
    exercises: [
      main("barbell-row", 4, 6, 6, 8, 65, 60, 2.5, "Strict, no hip heave. You've done 60 × 10."),
      acc("assisted-pull-up", 3, 6, 10, 2, null, "No history: calibrate the assistance. Progress by one pin LESS assistance. The road to your first pull-up.", { progression: "assisted", restSec: 120 }),
      acc("chest-supported-row", 3, 8, 12, 2, null, "Machine. No history: calibrate. Spares the lower back.", { restSec: 120 }),
      acc("cable-rear-delt-fly", 3, 12, 20, 1.5, 16.5, "Start on the 16.5 kg pin."),
      acc("incline-db-curl", 3, 8, 12, 1.5, 10, "Per hand."),
      acc("hammer-curl", 2, 8, 12, 1.5, 15, "Per hand. 12.5 kg if 8 reps aren't there."),
    ],
  },
  {
    id: "day-legs-a", order: 2, name: "Legs A", focus: "Quads", kind: "lift", notes: "",
    exercises: [
      main("back-squat", 4, 6, 6, 8, 85, 77.5, 2.5, "Inside the rack, safety arms just below the bottom position on every set including warm-ups. Hard cap 1 RIR.", 210),
      acc("hack-squat", 3, 8, 12, 2, null, "No history: calibrate. Full depth.", { restSec: 120 }),
      acc("leg-extension", 3, 10, 15, 1.5, 102.5, "The same load on all sets."),
      acc("lying-leg-curl", 2, 10, 15, 2, 37.5, "The second weekly hamstring hit."),
      acc("hip-adduction", 2, 10, 15, 2, 52.5, ""),
      acc("seated-calf-raise", 4, 10, 15, 1.5, 40, "Pause at the bottom stretch."),
      acc("cable-crunch", 3, 10, 15, 2, 27, "Start on the 27 kg pin."),
    ],
  },
  {
    id: "day-push-2", order: 3, name: "Push 2", focus: "Shoulders", kind: "lift", notes: "",
    exercises: [
      main("smith-ohp", 5, 8, 6, 10, 25, 22.5, 2.5, "Stoppers set. Log plates only (Smith bar weight unknown)."),
      acc("assisted-dip", 3, 8, 12, 2, null, "The second weekly chest hit: lean forward ~30°, elbows slightly flared. No history: calibrate. Progress by one pin less assistance.", { progression: "assisted", restSec: 120 }),
      acc("pec-deck", 3, 10, 15, 1.5, null, "No history: calibrate."),
      acc("db-lateral-raise", 4, 12, 20, 1.5, null, "Per hand. No history: calibrate (start ~5 kg)."),
      acc("skull-crusher", 3, 8, 12, 1.5, 20, "Barbell on the flat bench."),
    ],
  },
  {
    id: "day-pull-2", order: 4, name: "Pull 2", focus: "Lats", kind: "lift", notes: "Easy cardio only today: a leg day follows.",
    exercises: [
      main("lat-pulldown", 5, 8, 6, 10, 80, 72.5, null, "Full stretch at the top, no swinging. Progress one pin heavier."),
      acc("seated-cable-row", 3, 8, 12, 2, 23.5, "Start on the 23.5 kg pin.", { restSec: 120 }),
      acc("reverse-pec-deck", 3, 12, 20, 1.5, null, "No history: calibrate."),
      acc("machine-preacher-curl", 3, 8, 12, 1.5, 35, "Replaces the cable curl. The same load on all sets (you've done 35 × 10, 42.5 × 8)."),
      acc("barbell-shrug", 2, 10, 15, 2, 70, ""),
    ],
  },
  {
    id: "day-legs-b", order: 5, name: "Legs B", focus: "Hamstrings & glutes", kind: "lift", notes: "",
    exercises: [
      main("barbell-rdl", 5, 8, 6, 8, null, null, 2.5, "First session: ramp 20 → 40 → 60 kg × 5, then 10 kg jumps; the first set of 6–8 at 3 RIR is your top set (expect ~70–80 kg, ceiling 80 kg in session 1). +5 kg jumps allowed in weeks 1–3 if the top set had 3+ RIR.", 210),
      acc("lying-leg-curl", 3, 8, 12, 1.5, 45, "The same load on all sets."),
      acc("machine-hip-thrust", 3, 8, 12, 2, 100, "Drop a step if 8 clean reps aren't there. 1 s squeeze at the top.", { restSec: 120 }),
      acc("smith-reverse-lunge", 2, 8, 12, 2, null, "Replaces the Bulgarian split squat. Stoppers set. All reps on one leg, then switch. Calibrate from the empty bar; log plates only.", { perSide: true, restSec: 120 }),
      acc("hip-abduction", 2, 12, 20, 1.5, 60, ""),
      acc("leg-press-calf-raise", 3, 10, 15, 1.5, null, "No history: calibrate. Full stretch at the bottom."),
      acc("reverse-crunch", 3, 10, 15, 2, null, "Bodyweight.", { progression: "none" }),
    ],
  },
  {
    id: "day-rest", order: 6, name: "Active rest", focus: "Recovery", kind: "rest",
    notes: "No lifting. Easy 30–60 min walk (incline walk at conversation pace is fine) plus 10 min of easy mobility.",
    exercises: [],
  },
];

export function buildSeedProgram(nowIso: string): Program {
  return {
    id: PROGRAM_ID,
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    rev: 1,
    name: "PPL Powerbuilding · Block 1",
    startDate: "2026-12-02",
    weeks: 7,
    calibrationWeeks: [1],
    deloadWeek: 7,
    active: true,
    days,
    source: "Coach programme file (program.md), 2 Dec 2026",
    rules: [
      "Rotation: if a day is missed, do the next session in order. Never two sessions in one day.",
      "Main lifts: one top set at ~2 RIR, then 2 back-off sets ~10% lighter (rounded to a load that exists).",
      "Top set reaches the top of its range at 2+ RIR: add load next time. In range: same load, beat the reps. Below range twice: take the top set 5–10% lighter.",
      "Rate cap: no main lift goes up more than ~10 kg in 4 weeks (lower body) or ~5 kg (upper body).",
      "Accessories: same weight on all sets. When every set hits the top of the range, move to the next available load. Assisted: one pin less assistance.",
      "Week 1 is calibration: every set stops at ~3 RIR and main lifts do only 1 back-off set.",
      "Week 7 is the planned deload. Deload earlier if 2 warning signs show for 2 weeks running: falling reps, rising effort, poor sleep/energy, or weight loss above ~1%/week.",
      "Rest: main lifts 3–4 min, compound accessories 2 min, isolation 60–90 s.",
      "Cardio after lifting. Easy incline walk or elliptical. No stair master or intervals the day before a leg day.",
    ],
  };
}
