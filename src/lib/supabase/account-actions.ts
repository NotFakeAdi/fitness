"use server";
import { isMissingTableError } from "../sync/remote";
import { REMOTE_TABLE, SYNC_TABLES } from "../sync/tables";
import { createAdminSupabase } from "./admin";
import { createServerSupabase } from "./server";

export type DeleteAccountResult = { ok: true } | { ok: false; error: string };

/**
 * Permanently delete the signed-in user's account and every cloud row they own.
 * The caller is verified with getUser() (validated by Supabase Auth); the
 * deletes run with the service-role client. Children are deleted before parents
 * (reverse sync order) so composite foreign keys never block a delete.
 * error_logs rows are kept with user_id set null by the auth.users FK.
 */
export async function deleteMyAccount(): Promise<DeleteAccountResult> {
  try {
    const supabase = await createServerSupabase();
    if (!supabase) return { ok: false, error: "Accounts are not set up in this build." };
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { ok: false, error: "You are not signed in. Sign in again and retry." };
    const uid = data.user.id;

    const admin = createAdminSupabase();
    const tables = [...SYNC_TABLES].reverse().map((t) => REMOTE_TABLE[t]);
    for (const table of [...tables, "activity_logs", "feedback"]) {
      const { error: delError } = await admin.from(table).delete().eq("user_id", uid);
      // A table from a migration this project has not run yet holds nothing to delete.
      if (delError && isMissingTableError(delError)) continue;
      if (delError) return { ok: false, error: `Could not delete ${table}: ${delError.message}` };
    }

    // Removes the auth user; profiles cascades, error_logs.user_id is set null.
    const { error: authError } = await admin.auth.admin.deleteUser(uid);
    if (authError) return { ok: false, error: `Could not delete the account: ${authError.message}` };

    // Clear the now-dangling session cookies on this response.
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
