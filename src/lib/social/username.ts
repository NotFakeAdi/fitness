/**
 * Username rules. Mirrors the CHECK constraint and claim_username() in
 * supabase/migrations/0005_social.sql; keep the two in step.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const DISPLAY_NAME_MAX = 40;

export const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;

/** Same list as public.reserved_usernames. */
export const RESERVED_USERNAMES: readonly string[] = [
  "admin", "administrator", "dusk", "support", "root", "api", "login", "logout",
  "signup", "help", "settings", "me", "null", "undefined", "system", "moderator",
  "mod", "staff", "official", "people", "profile", "dashboard", "training", "food",
  "progress", "auth", "owner",
];

const RESERVED = new Set(RESERVED_USERNAMES);

/** Trim, drop one leading "@", lowercase. Does not validate. */
export function normalizeUsername(input: string): string {
  let s = input.trim();
  if (s.startsWith("@")) s = s.slice(1);
  return s.toLowerCase();
}

export type UsernameCheck = { ok: true; value: string } | { ok: false; value: string; reason: string };

/** Validate a username as typed. `value` is the normalized form either way. */
export function validateUsername(input: string): UsernameCheck {
  const value = normalizeUsername(input);
  const fail = (reason: string): UsernameCheck => ({ ok: false, value, reason });
  if (value.length < USERNAME_MIN) return fail(`At least ${USERNAME_MIN} characters.`);
  if (value.length > USERNAME_MAX) return fail(`At most ${USERNAME_MAX} characters.`);
  if (!USERNAME_RE.test(value)) return fail("Only letters, numbers, _ and . are allowed.");
  if (value.startsWith(".") || value.endsWith(".")) return fail("Can't start or end with a dot.");
  if (value.includes("..")) return fail("Can't contain two dots in a row.");
  if (RESERVED.has(value)) return fail("That username is reserved.");
  return { ok: true, value };
}

export type DisplayNameCheck = { ok: true; value: string | null } | { ok: false; value: string; reason: string };

/** Display names are optional (empty -> null), at most 40 characters after trimming. */
export function validateDisplayName(input: string): DisplayNameCheck {
  const value = input.trim().replace(/\s+/g, " ");
  if (!value) return { ok: true, value: null };
  if ([...value].length > DISPLAY_NAME_MAX) return { ok: false, value, reason: `At most ${DISPLAY_NAME_MAX} characters.` };
  return { ok: true, value };
}
