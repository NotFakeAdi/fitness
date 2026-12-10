"use client";
import { createProgramFromTemplate } from "@/lib/programs/create";
import { getTemplate } from "@/lib/programs/templates";
import type { DateKey } from "@/lib/types";

/**
 * Onboarding's programme answer. The default is "later": nothing is created, so skipping the
 * step leaves the account with no programme at all (a totally blank start).
 */
export type ProgrammeChoice = { kind: "later" } | { kind: "template"; templateId: string };

export const DECIDE_LATER: ProgrammeChoice = { kind: "later" };

/** Applies the choice. Returns the created programme's name, or null when nothing was created. */
export async function applyProgrammeChoice(choice: ProgrammeChoice, startDate: DateKey): Promise<string | null> {
  if (choice.kind !== "template" || !getTemplate(choice.templateId)) return null;
  const p = await createProgramFromTemplate(choice.templateId, { startDate });
  return p.name;
}
