import { describe, expect, it } from "vitest";
import { SEED_EXERCISE_IDS } from "../seed/exercises";
import {
  DAYS_PER_WEEK_OPTIONS, PROGRAM_TEMPLATES, blankDay, buildCustomProgram, buildProgramFromTemplate, getTemplate, liftDayNames, resizeBlock, templatesForDays,
} from "./templates";

describe("resizeBlock", () => {
  it("keeps a last-week deload on the last week", () => {
    expect(resizeBlock({ weeks: 8, deloadWeek: 8, calibrationWeeks: [1] }, 6)).toEqual({ weeks: 6, deloadWeek: 6, calibrationWeeks: [1] });
    expect(resizeBlock({ weeks: 8, deloadWeek: 8, calibrationWeeks: [1] }, 10)).toEqual({ weeks: 10, deloadWeek: 10, calibrationWeeks: [1] });
  });
  it("keeps a mid-block deload, pulls one past the end back in, drops calibration weeks past the end", () => {
    expect(resizeBlock({ weeks: 8, deloadWeek: 4, calibrationWeeks: [1, 5] }, 10)).toEqual({ weeks: 10, deloadWeek: 4, calibrationWeeks: [1, 5] });
    expect(resizeBlock({ weeks: 8, deloadWeek: 6, calibrationWeeks: [1, 5] }, 4)).toEqual({ weeks: 4, deloadWeek: 4, calibrationWeeks: [1] });
  });
});

const ids = new Set(SEED_EXERCISE_IDS);
let n = 0;
const newId = () => `id-${++n}`;

describe("programme templates", () => {
  it("has the expected splits", () => {
    expect(PROGRAM_TEMPLATES.map((t) => t.id)).toEqual([
      "full-body-ab", "full-body-3x", "ppl-3", "upper-lower-4", "phul-4", "bro-split-5", "upper-lower-ppl-5", "ppl-6", "arnold-6",
    ]);
    expect(new Set(PROGRAM_TEMPLATES.map((t) => t.id)).size).toBe(PROGRAM_TEMPLATES.length);
  });

  it("uses only exercise ids from the seed library", () => {
    const missing: string[] = [];
    for (const t of PROGRAM_TEMPLATES) for (const d of t.days) for (const e of d.exercises) if (!ids.has(e.exerciseId)) missing.push(`${t.id}: ${e.exerciseId}`);
    expect(missing).toEqual([]);
  });

  it("offers at least one split for every days-per-week choice", () => {
    for (const d of DAYS_PER_WEEK_OPTIONS) expect(templatesForDays(d).length, `${d} days`).toBeGreaterThan(0);
    expect(templatesForDays(3).map((t) => t.id)).toEqual(["full-body-ab", "full-body-3x", "ppl-3"]);
    expect(templatesForDays(5).map((t) => t.id)).toEqual(["bro-split-5", "upper-lower-ppl-5"]);
  });

  it("has lift days matching its days per week (A/B full body covers 2–3)", () => {
    for (const t of PROGRAM_TEMPLATES) {
      const lifts = t.days.filter((d) => d.kind === "lift").length;
      if (t.id === "full-body-ab") expect(lifts).toBe(2);
      else expect(t.daysPerWeek, t.id).toEqual([lifts]);
    }
    expect(liftDayNames(getTemplate("bro-split-5")!)).toEqual(["Chest", "Back", "Shoulders", "Legs", "Arms"]);
    expect(liftDayNames(getTemplate("arnold-6")!)).toEqual(["Chest & Back A", "Shoulders & Arms A", "Legs A", "Chest & Back B", "Shoulders & Arms B", "Legs B"]);
  });

  it("has at least one rest day, never two in a row, and empty rest days", () => {
    for (const t of PROGRAM_TEMPLATES) {
      const kinds = t.days.map((d) => d.kind);
      expect(kinds, t.id).toContain("rest");
      // The rotation wraps around: the last and first day are neighbours too.
      kinds.forEach((k, i) => expect(k === "rest" && kinds[(i + 1) % kinds.length] === "rest", `${t.id} day ${i}`).toBe(false));
      for (const d of t.days) if (d.kind === "rest") expect(d.exercises).toEqual([]);
      for (const d of t.days) if (d.kind === "lift") expect(d.exercises.length, `${t.id} ${d.name}`).toBeGreaterThanOrEqual(4);
      expect(t.description.length).toBeGreaterThan(20);
    }
  });

  it("prescribes sane sets, reps and progression", () => {
    for (const t of PROGRAM_TEMPLATES) for (const d of t.days) for (const e of d.exercises) {
      const where = `${t.id} ${d.name} ${e.exerciseId}`;
      expect(e.repMin! <= e.repMax!, where).toBe(true);
      if (e.role === "main") {
        expect(e).toMatchObject({ progression: "topset", sets: 1 });
        expect(e.backoffSets! >= 1 && e.backoffRepMin! <= e.backoffRepMax!, where).toBe(true);
      } else {
        expect(e.progression === "double" || e.progression === "none", where).toBe(true);
        expect(e.sets >= 2 && e.backoffSets === null, where).toBe(true);
      }
    }
  });
});

describe("buildProgramFromTemplate", () => {
  it("builds an active programme with no start weights and calibration week 1", () => {
    const t = getTemplate("ppl-6")!;
    const p = buildProgramFromTemplate(t, { startDate: "2026-12-10", newId });
    expect(p).toMatchObject({ name: t.name, startDate: "2026-12-10", weeks: 8, deloadWeek: 8, calibrationWeeks: [1], active: true });
    expect(p.days.map((d) => d.order)).toEqual(t.days.map((_, i) => i));
    expect(p.days).toHaveLength(7);
    for (const d of p.days) for (const e of d.exercises) {
      expect(e.startWeight).toBeNull();
      expect(e.backoffStartWeight).toBeNull();
    }
    const allIds = [p.id, ...p.days.map((d) => d.id), ...p.days.flatMap((d) => d.exercises.map((e) => e.id))];
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(p.rules.some((r) => r.includes("Week 8 is the planned deload"))).toBe(true);
  });

  it("honours a custom block length", () => {
    const p = buildProgramFromTemplate(getTemplate("ppl-3")!, { startDate: "2026-12-10", weeks: 6, newId });
    expect(p).toMatchObject({ weeks: 6, deloadWeek: 6 });
  });

  it("builds an empty custom programme with one blank training day", () => {
    const p = buildCustomProgram({ startDate: "2026-12-10", newId });
    expect(p.days).toHaveLength(1);
    expect(p.days[0]).toMatchObject({ order: 0, kind: "lift", exercises: [] });
    expect(blankDay("rest", 3, newId)).toMatchObject({ order: 3, kind: "rest", name: "Rest", exercises: [] });
  });
});
