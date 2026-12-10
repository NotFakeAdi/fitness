import { SHARE_SCOPES, type ShareScope, type ShareScopes } from "./types";

export const DEFAULT_SCOPES: ShareScopes = { workouts: true, live: true, body: false, nutrition: false };

export const SCOPE_LABEL: Record<ShareScope, string> = {
  workouts: "Workouts",
  live: "Live",
  body: "Body",
  nutrition: "Food",
};

export const SCOPE_HINT: Record<ShareScope, string> = {
  workouts: "Workout history, sets, PRs and consistency",
  live: "When you're training right now, and which exercise",
  body: "Bodyweight and measurements",
  nutrition: "Daily calories and macros",
};

/** Coerce a DB row (booleans that may be null) into scopes. */
export function scopesFromRow(r: Partial<Record<ShareScope, boolean | null>>): ShareScopes {
  return {
    workouts: r.workouts ?? DEFAULT_SCOPES.workouts,
    live: r.live ?? DEFAULT_SCOPES.live,
    body: r.body ?? DEFAULT_SCOPES.body,
    nutrition: r.nutrition ?? DEFAULT_SCOPES.nutrition,
  };
}

export function hasAnyScope(s: ShareScopes): boolean {
  return SHARE_SCOPES.some((k) => s[k]);
}

/** "Workouts · Live" (or "Nothing shared"). */
export function scopeSummary(s: ShareScopes): string {
  const on = SHARE_SCOPES.filter((k) => s[k]).map((k) => SCOPE_LABEL[k]);
  return on.length ? on.join(" · ") : "Nothing shared";
}

/** Can the viewer see the owner's live session card? */
export const seesLive = (s: ShareScopes) => s.live || s.workouts;
/** Can the viewer see the owner's training history? */
export const seesHistory = (s: ShareScopes) => s.workouts;

export function toggleScope(s: ShareScopes, k: ShareScope, on: boolean): ShareScopes {
  return { ...s, [k]: on };
}
