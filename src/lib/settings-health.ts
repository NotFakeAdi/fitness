import type { Settings } from "./types";

type MaybeSettings = { profile?: Settings["profile"] | null; notifications?: Settings["notifications"] | null } | null | undefined;

/**
 * Whether the user uses a reliever inhaler.
 *
 * Migration rule (no write needed): settings rows created before the field existed
 * lack it and read as true, so existing installs keep the inhaler reminder they
 * always had. New installs get an explicit false from defaultSettings(), and the
 * onboarding wizard writes the user's own answer.
 */
export function usesInhaler(s: MaybeSettings): boolean {
  const v = s?.profile?.usesInhaler;
  return typeof v === "boolean" ? v : true;
}

/** Show the inhaler line in the pre-workout safety check: uses an inhaler and the reminder is on. */
export function showInhalerCheck(s: MaybeSettings): boolean {
  return usesInhaler(s) && (s?.notifications?.inhalerReminder ?? true);
}
