import "server-only";
import { cache } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { LOGS_LIMIT, USERS_PER_PAGE, dayRangeToIso, pageRange, sanitizeSearch, type LogFilters } from "./filters";
import { requireAdmin } from "./require-admin";
import type { ActivityLogRow, AppConfig, ErrorLogRow, FeedbackRow, Profile } from "./types";

// Read-only loaders for /admin. Each one re-verifies the caller through
// requireAdmin() before touching the service-role client.

export interface AdminPulse {
  totalUsers: number;
  active24h: number;
  workoutsLogged: number;
  feedbackCount: number;
  errorCount: number;
  errors24h: number;
}

export interface AdminUserRow extends Profile {
  last_sign_in_at: string | null;
  banned_until: string | null;
}

export interface AdminUsersPage {
  users: AdminUserRow[];
  page: number;
  perPage: number;
  total: number;
  currentUserId: string;
  activeAdminCount: number;
}

/** Log rows carry the owner's email (null when unknown or deleted). */
export type WithEmail<T> = T & { email: string | null };

export type AdminLogs =
  | { tab: "activity"; rows: WithEmail<ActivityLogRow>[] }
  | { tab: "errors"; rows: WithEmail<ErrorLogRow>[] }
  | { tab: "feedback"; rows: WithEmail<FeedbackRow>[] };

const DAY_MS = 24 * 60 * 60 * 1000;
const AUTH_PAGE = 1000;
const AUTH_MAX_PAGES = 20;

async function ctxOrThrow() {
  const auth = await requireAdmin();
  if (!auth.ok) throw new Error(auth.error);
  return auth.ctx;
}

/** All auth users (capped at 20k), once per request. */
const listAuthUsers = cache(async (admin: SupabaseClient): Promise<User[]> => {
  const all: User[] = [];
  for (let page = 1; page <= AUTH_MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: AUTH_PAGE });
    if (error) break;
    all.push(...data.users);
    if (data.users.length < AUTH_PAGE) break;
  }
  return all;
});

const countOf = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const { count, error } = await q;
  return error ? 0 : (count ?? 0);
};

export async function getAdminPulse(): Promise<AdminPulse> {
  const { admin } = await ctxOrThrow();
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const head = { count: "exact" as const, head: true };

  const [totalUsers, workoutsLogged, feedbackCount, errorCount, errors24h, activity, authUsers] = await Promise.all([
    countOf(admin.from("profiles").select("id", head)),
    countOf(admin.from("sessions").select("id", head).eq("status", "completed").is("deleted_at", null)),
    countOf(admin.from("feedback").select("id", head)),
    countOf(admin.from("error_logs").select("id", head)),
    countOf(admin.from("error_logs").select("id", head).gte("created_at", since)),
    admin.from("activity_logs").select("user_id").gte("created_at", since).limit(10_000),
    listAuthUsers(admin),
  ]);

  // Distinct users with activity in the last 24h, plus anyone who signed in
  // in that window (covers clients that do not log activity yet).
  const active = new Set<string>();
  for (const r of (activity.data ?? []) as { user_id: string }[]) active.add(r.user_id);
  const sinceMs = Date.now() - DAY_MS;
  for (const u of authUsers) if (u.last_sign_in_at && Date.parse(u.last_sign_in_at) >= sinceMs) active.add(u.id);

  return { totalUsers, active24h: active.size, workoutsLogged, feedbackCount, errorCount, errors24h };
}

export async function getAppConfig(): Promise<AppConfig> {
  const { admin } = await ctxOrThrow();
  const { data } = await admin.from("app_config").select("*").eq("id", 1).maybeSingle<AppConfig>();
  return data ?? { id: 1, allow_signups: true, broadcast_message: null, broadcast_updated_at: null };
}

export async function getAdminUsers(page = 0): Promise<AdminUsersPage> {
  const { admin, userId } = await ctxOrThrow();
  const { from, to } = pageRange(page, USERS_PER_PAGE);
  const [list, admins, authUsers] = await Promise.all([
    admin.from("profiles").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(from, to),
    countOf(admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("status", "active")),
    listAuthUsers(admin),
  ]);
  if (list.error) throw new Error(`Could not load users: ${list.error.message}`);
  const byId = new Map(authUsers.map((u) => [u.id, u]));
  const users = ((list.data ?? []) as Profile[]).map((p) => {
    const u = byId.get(p.id);
    return { ...p, last_sign_in_at: u?.last_sign_in_at ?? null, banned_until: (u as { banned_until?: string } | undefined)?.banned_until ?? null };
  });
  return { users, page, perPage: USERS_PER_PAGE, total: list.count ?? users.length, currentUserId: userId, activeAdminCount: admins };
}

/** Profile ids whose email contains the text (null = no email filter). */
async function userIdsForEmail(admin: SupabaseClient, email: string | null): Promise<string[] | null> {
  const term = sanitizeSearch(email);
  if (!term) return null;
  const { data } = await admin.from("profiles").select("id").ilike("email", `%${term}%`).limit(500);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

async function attachEmails<T extends { user_id: string | null }>(admin: SupabaseClient, rows: T[]): Promise<WithEmail<T>[]> {
  const ids = [...new Set(rows.map((r) => r.user_id).filter((x): x is string => !!x))];
  const emails = new Map<string, string | null>();
  if (ids.length) {
    const { data } = await admin.from("profiles").select("id, email").in("id", ids);
    for (const p of (data ?? []) as { id: string; email: string | null }[]) emails.set(p.id, p.email);
  }
  return rows.map((r) => ({ ...r, email: r.user_id ? (emails.get(r.user_id) ?? null) : null }));
}

/** The 100 newest rows of the selected tab, filtered by action / email / text / day range. */
export async function getAdminLogs(f: LogFilters): Promise<AdminLogs> {
  const { admin } = await ctxOrThrow();
  const table = f.tab === "activity" ? "activity_logs" : f.tab === "errors" ? "error_logs" : "feedback";
  const ids = await userIdsForEmail(admin, f.email);
  if (ids && ids.length === 0) return { tab: f.tab, rows: [] } as AdminLogs;

  let q = admin.from(table).select("*").order("created_at", { ascending: false }).limit(LOGS_LIMIT);
  if (ids) q = q.in("user_id", ids);
  const { gte, lt } = dayRangeToIso(f.from, f.to);
  if (gte) q = q.gte("created_at", gte);
  if (lt) q = q.lt("created_at", lt);
  const term = sanitizeSearch(f.q);
  if (f.tab === "activity" && f.action) q = q.eq("action", f.action);
  if (term && f.tab === "errors") q = q.or(`message.ilike.%${term}%,source.ilike.%${term}%`);
  if (term && f.tab === "feedback") q = q.or(`message.ilike.%${term}%,route.ilike.%${term}%`);

  const { data, error } = await q;
  if (error) throw new Error(`Could not load ${f.tab}: ${error.message}`);
  const rows = await attachEmails(admin, (data ?? []) as { user_id: string | null }[]);
  return { tab: f.tab, rows } as AdminLogs;
}
