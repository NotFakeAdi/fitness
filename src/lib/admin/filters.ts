// Pure helpers for the admin page: searchParams parsing, pagination, search
// sanitising and access-change rules. No Supabase or Next imports (unit tested).
import { z } from "zod";
import { ACTIVITY_ACTIONS, type ActivityAction, type ProfileRole, type ProfileStatus } from "./types";

export const ADMIN_TABS = ["activity", "errors", "feedback"] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export const USERS_PER_PAGE = 50;
export const LOGS_LIMIT = 100;
export const BROADCAST_MAX_CHARS = 500;

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export interface LogFilters {
  tab: AdminTab;
  action: ActivityAction | null;
  email: string | null;
  q: string | null;
  /** YYYY-MM-DD, inclusive (UTC). */
  from: string | null;
  /** YYYY-MM-DD, inclusive (UTC). */
  to: string | null;
}

export interface AdminFilters extends LogFilters {
  /** 0-based users page. */
  page: number;
}

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Trimmed, non-empty, length-capped string or null. */
export function cleanText(v: string | string[] | undefined, max = 100): string | null {
  const s = first(v)?.trim();
  return s ? s.slice(0, max) : null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD form, else null. */
export function parseDay(v: string | string[] | undefined): string | null {
  const s = first(v)?.trim();
  if (!s || !DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  return s;
}

export function parsePage(v: string | string[] | undefined): number {
  const n = Number(first(v));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 10_000) : 0;
}

export function parseAdminFilters(sp: SearchParamsRecord): AdminFilters {
  const tab = first(sp.tab);
  const action = first(sp.action);
  let from = parseDay(sp.from);
  let to = parseDay(sp.to);
  if (from && to && from > to) [from, to] = [to, from];
  return {
    tab: (ADMIN_TABS as readonly string[]).includes(tab ?? "") ? (tab as AdminTab) : "activity",
    action: (ACTIVITY_ACTIONS as readonly string[]).includes(action ?? "") ? (action as ActivityAction) : null,
    email: cleanText(sp.email, 320),
    q: cleanText(sp.q, 100),
    from,
    to,
    page: parsePage(sp.page),
  };
}

/** Inclusive start / exclusive end ISO timestamps for a day range (UTC). */
export function dayRangeToIso(from: string | null, to: string | null): { gte: string | null; lt: string | null } {
  let lt: string | null = null;
  if (to) {
    const end = new Date(`${to}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    lt = end.toISOString();
  }
  return { gte: from ? new Date(`${from}T00:00:00Z`).toISOString() : null, lt };
}

/** Offset range for supabase-js .range(from, to) (both inclusive). */
export function pageRange(page: number, perPage = USERS_PER_PAGE): { from: number; to: number } {
  const p = Math.max(0, Math.floor(page));
  return { from: p * perPage, to: p * perPage + perPage - 1 };
}

/**
 * Makes user text safe inside a PostgREST ilike pattern and an .or() filter
 * string: drops LIKE wildcards, escapes and the characters PostgREST uses as
 * separators ( , . ( ) : " * ). Returns null when nothing is left.
 */
export function sanitizeSearch(q: string | null | undefined): string | null {
  if (!q) return null;
  const s = q.replace(/[%_\\,().:"*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return s || null;
}

/** Serialises filters back to a query string (defaults omitted). */
export function filtersToQuery(f: Partial<AdminFilters>): string {
  const p = new URLSearchParams();
  if (f.tab && f.tab !== "activity") p.set("tab", f.tab);
  if (f.action) p.set("action", f.action);
  if (f.email) p.set("email", f.email);
  if (f.q) p.set("q", f.q);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.page) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

// ---------------------------------------------------------------- action inputs

export const allowSignupsSchema = z.boolean();

/** null clears; text is trimmed, empty becomes null, max 500 chars. */
export const broadcastSchema = z
  .string()
  .trim()
  .max(BROADCAST_MAX_CHARS, `Keep the broadcast under ${BROADCAST_MAX_CHARS} characters.`)
  .nullable()
  .transform((v) => (v ? v : null));

export const setUserAccessSchema = z.object({
  userId: z.uuid("Unknown user."),
  status: z.enum(["active", "revoked"]),
});

// ---------------------------------------------------------------- access rules

export interface AccessTarget {
  id: string;
  role: ProfileRole;
  status: ProfileStatus;
}

/**
 * Whether an admin may set a user's status. Revoking yourself or the last
 * active admin is refused so the app can never lock out all admins.
 */
export function checkAccessChange(args: {
  actorId: string;
  target: AccessTarget | null;
  next: ProfileStatus;
  activeAdminCount: number;
}): { ok: true } | { ok: false; error: string } {
  const { actorId, target, next, activeAdminCount } = args;
  if (!target) return { ok: false, error: "That user no longer exists." };
  if (next === "revoked") {
    if (target.id === actorId) return { ok: false, error: "You cannot revoke your own access." };
    if (target.role === "admin" && target.status === "active" && activeAdminCount <= 1) {
      return { ok: false, error: "You cannot revoke the last active admin." };
    }
  }
  return { ok: true };
}

/** ban_duration for auth.admin.updateUserById: ~100 years, or lift the ban. */
export const banDurationFor = (status: ProfileStatus) => (status === "revoked" ? "876000h" : "none");
