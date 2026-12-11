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

/**
 * Loads the owner's own coach programme (lib/seed/program.ts, PPL Powerbuilding Block 1) as the
 * active one. Offered only to the owner's account. Re-activates the existing copy if one exists
 * (even soft-deleted) instead of creating a second.
 */
export async function loadOwnerProgram(): Promise<Program> {
  const { buildSeedProgram, PROGRAM_ID } = await import("../seed/program");
  let out!: Program;
  await repo.batch(["programs"], async () => {
    const all = await getDb().programs.toArray();
    for (const p of all) if (p.id !== PROGRAM_ID && p.active && !p.deletedAt) await repo.update("programs", p.id, { active: false });
    const existing = all.find((p) => p.id === PROGRAM_ID);
    if (existing) {
      out = (await repo.update("programs", PROGRAM_ID, { active: true, deletedAt: null })) as Program;
    } else {
      const { createdAt: _c, updatedAt: _u, deletedAt: _d, rev: _r, ...rec } = buildSeedProgram(new Date().toISOString());
      void _c; void _u; void _d; void _r;
      out = await repo.create("programs", { ...rec, active: true });
    }
  });
  return out;
}

/** Usernames that may load the owner programme. */
export const OWNER_USERNAMES = ["breezesk"];
