"use client";
import * as React from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export interface SignedIn {
  supabase: SupabaseClient;
  userId: string;
}

/**
 * The signed-in Supabase user, or null (local-only mode, signed out, or still loading).
 * Follows sign-in / sign-out without a reload.
 */
export function useSignedInUser(): SignedIn | null {
  const [userId, setUserId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setUserId(data.session?.user.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setUserId(session?.user.id ?? null);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const supabase = userId ? getBrowserSupabase() : null;
  return React.useMemo(() => (supabase && userId ? { supabase, userId } : null), [supabase, userId]);
}
