import "server-only";
import type { User } from "@supabase/supabase-js";
import type { Profile } from "../admin/types";
import { createServerSupabase } from "./server";

/**
 * The signed-in user (validated with the Auth server via getUser, never
 * getSession) and their profiles row. Both null when signed out or when
 * Supabase is not configured.
 */
export async function getCurrentUserAndProfile(): Promise<{ user: User | null; profile: Profile | null }> {
  const supabase = await createServerSupabase();
  if (!supabase) return { user: null, profile: null };
  const { data, error } = await supabase.auth.getUser();
  const user = error ? null : data.user;
  if (!user) return { user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle<Profile>();
  return { user, profile: profile ?? null };
}
