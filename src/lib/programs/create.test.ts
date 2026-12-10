import { beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "../db";
import { repo } from "../repo";
import { buildSeedProgram, PROGRAM_ID } from "../seed/program";
import { createCustomProgram, createProgramFromTemplate } from "./create";

let dbn = 0;
beforeEach(() => {
  __setDb(new FitnessDB(`test-programs-${++dbn}`));
});

describe("createProgramFromTemplate (fake-indexeddb)", () => {
  it("saves the template as the only active programme and queues it for sync", async () => {
    const p = await createProgramFromTemplate("upper-lower-4", { startDate: "2026-12-10" });
    const saved = await getDb().programs.get(p.id);
    expect(saved).toMatchObject({ name: "Upper / Lower", active: true, rev: 1, deletedAt: null, startDate: "2026-12-10" });
    expect(saved!.days.filter((d) => d.kind === "lift")).toHaveLength(4);
    const ops = await getDb().outbox.toArray();
    expect(ops.some((o) => o.table === "programs" && o.recordId === p.id)).toBe(true);
  });

  it("switches every other active programme off without deleting it", async () => {
    const t = new Date().toISOString();
    await repo.create("programs", buildSeedProgram(t));
    const first = await createProgramFromTemplate("ppl-3", { startDate: "2026-12-10" });
    const second = await createProgramFromTemplate("arnold-6", { startDate: "2026-12-11", weeks: 6 });

    const all = await getDb().programs.toArray();
    expect(all).toHaveLength(3);
    expect(all.filter((p) => p.active).map((p) => p.id)).toEqual([second.id]);
    expect(all.every((p) => p.deletedAt === null)).toBe(true);
    const seed = await getDb().programs.get(PROGRAM_ID);
    expect(seed).toMatchObject({ active: false, rev: 2 });
    expect((await getDb().programs.get(first.id))!.active).toBe(false);
    expect(second).toMatchObject({ weeks: 6, deloadWeek: 6 });
  });

  it("rejects an unknown template and changes nothing", async () => {
    await expect(createProgramFromTemplate("nope", { startDate: "2026-12-10" })).rejects.toThrow(/Unknown/);
    expect(await getDb().programs.count()).toBe(0);
  });

  it("creates an empty custom programme as the active one", async () => {
    const a = await createProgramFromTemplate("ppl-6", { startDate: "2026-12-10" });
    const c = await createCustomProgram({ startDate: "2026-12-10" });
    expect(c).toMatchObject({ name: "My programme", active: true, source: "Custom programme" });
    expect(c.days).toHaveLength(1);
    expect((await getDb().programs.get(a.id))!.active).toBe(false);
  });
});
