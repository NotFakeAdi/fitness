import { getDb } from "../db";
import { repo } from "../repo";
import type { DateKey, Program } from "../types";
import { buildCustomProgram, buildProgramFromTemplate, getTemplate, type NewProgram } from "./templates";

export interface CreateOpts {
  startDate: DateKey;
  weeks?: number;
}

/**
 * Saves a new programme as the only active one: every other active programme is switched off
 * (never deleted, so its history and the Programme page can bring it back). One transaction,
 * and every write goes through the repo so it syncs like any other edit.
 */
async function saveAsActive(rec: NewProgram): Promise<Program> {
  let out!: Program;
  await repo.batch(["programs"], async () => {
    const others = (await getDb().programs.toArray()).filter((p) => !p.deletedAt && p.active);
    for (const p of others) await repo.update("programs", p.id, { active: false });
    out = await repo.create("programs", { ...rec, active: true });
  });
  return out;
}

/** Creates a programme from a ready-made split and makes it the active one. */
export async function createProgramFromTemplate(templateId: string, opts: CreateOpts): Promise<Program> {
  const t = getTemplate(templateId);
  if (!t) throw new Error(`Unknown programme template: ${templateId}`);
  return saveAsActive(buildProgramFromTemplate(t, opts));
}

/** Creates an empty programme ("Build my own") and makes it the active one. */
export async function createCustomProgram(opts: CreateOpts): Promise<Program> {
  return saveAsActive(buildCustomProgram(opts));
}
