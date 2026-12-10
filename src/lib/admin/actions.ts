"use server";
import { revalidatePath } from "next/cache";
import { allowSignupsSchema, banDurationFor, broadcastSchema, checkAccessChange, setUserAccessSchema, type AccessTarget } from "./filters";
import { requireAdmin } from "./require-admin";
import type { ProfileStatus } from "./types";

export type AdminActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/** Pause or resume new sign-ups (app_config.allow_signups). */
export async function setAllowSignups(allow: boolean): Promise<AdminActionResult> {
  try {
    const parsed = allowSignupsSchema.safeParse(allow);
    if (!parsed.success) return { ok: false, error: "Invalid value." };
    const auth = await requireAdmin();
    if (!auth.ok) return auth;
    const { error } = await auth.ctx.admin.from("app_config").upsert({ id: 1, allow_signups: parsed.data }, { onConflict: "id" });
    if (error) return { ok: false, error: `Could not save: ${error.message}` };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Set the broadcast banner (trimmed, max 500 chars). Empty or null clears it. */
export async function setBroadcast(message: string | null): Promise<AdminActionResult<{ message: string | null; updatedAt: string | null }>> {
  try {
    const parsed = broadcastSchema.safeParse(message);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." };
    const auth = await requireAdmin();
    if (!auth.ok) return auth;
    const { data, error } = await auth.ctx.admin
      .from("app_config")
      .upsert({ id: 1, broadcast_message: parsed.data }, { onConflict: "id" })
      .select("broadcast_message, broadcast_updated_at")
      .single<{ broadcast_message: string | null; broadcast_updated_at: string | null }>();
    if (error) return { ok: false, error: `Could not save: ${error.message}` };
    revalidatePath("/admin");
    return { ok: true, data: { message: data.broadcast_message, updatedAt: data.broadcast_updated_at } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Revoke or restore a user: profiles.status plus an Auth ban, so a revoked
 * user cannot sign in or refresh a session. Refuses to revoke yourself or the
 * last active admin.
 */
export async function setUserAccess(userId: string, status: ProfileStatus): Promise<AdminActionResult> {
  try {
    const parsed = setUserAccessSchema.safeParse({ userId, status });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
    const auth = await requireAdmin();
    if (!auth.ok) return auth;
    const { admin, userId: actorId } = auth.ctx;
    const next = parsed.data.status;

    const { data: target, error: tErr } = await admin
      .from("profiles")
      .select("id, role, status")
      .eq("id", parsed.data.userId)
      .maybeSingle<AccessTarget>();
    if (tErr) return { ok: false, error: `Could not load the user: ${tErr.message}` };

    const { count, error: cErr } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active");
    if (cErr) return { ok: false, error: `Could not count admins: ${cErr.message}` };

    const rule = checkAccessChange({ actorId, target: target ?? null, next, activeAdminCount: count ?? 0 });
    if (!rule.ok) return rule;

    // Ban first: if it fails, profiles.status still matches the Auth state.
    const { error: banErr } = await admin.auth.admin.updateUserById(parsed.data.userId, { ban_duration: banDurationFor(next) });
    if (banErr) return { ok: false, error: `Could not update sign-in access: ${banErr.message}` };

    const { error: uErr } = await admin.from("profiles").update({ status: next }).eq("id", parsed.data.userId);
    if (uErr) {
      // Keep Auth and profiles consistent: undo the ban change.
      await admin.auth.admin.updateUserById(parsed.data.userId, { ban_duration: banDurationFor(target!.status) }).catch(() => {});
      return { ok: false, error: `Could not update the profile: ${uErr.message}` };
    }

    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
