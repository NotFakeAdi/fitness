"use client";
import { getDb } from "@/lib/db";
import { PROGRAM_ID } from "@/lib/seed/program";
import { mutateProgram } from "@/lib/training/ops";

export type ProgrammeChoice = "starter" | "blank";

/**
 * Keep or switch off the seeded "PPL Powerbuilding" programme. Never deletes it:
 * a blank-slate user can switch it back on from the Programme page.
 * Returns false when the seeded programme is not on this device.
 */
export async function setStarterProgrammeActive(active: boolean): Promise<boolean> {
  const p = await getDb().programs.get(PROGRAM_ID);
  if (!p || p.deletedAt) return false;
  if (p.active === active) return true;
  await mutateProgram(PROGRAM_ID, () => ({ active }));
  return true;
}

export function applyProgrammeChoice(choice: ProgrammeChoice): Promise<boolean> {
  return setStarterProgrammeActive(choice === "starter");
}

/** Whether the seeded programme exists (inactive or not), for the "switch it back on" action. */
export async function hasStarterProgramme(): Promise<boolean> {
  const p = await getDb().programs.get(PROGRAM_ID);
  return !!p && !p.deletedAt;
}
