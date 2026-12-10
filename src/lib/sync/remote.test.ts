import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseRemote } from "./remote";

/**
 * Pulls must filter by user_id explicitly. RLS alone is not enough: shared-read
 * policies (0005_social.sql) let a viewer SELECT another user's rows, and those
 * must never be pulled into the viewer's local database.
 */
function fakeClient() {
  const calls: { method: string; args: unknown[] }[] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "order", "limit"]) {
    builder[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  const client = { from: (table: string) => { calls.push({ method: "from", args: [table] }); return builder; } };
  return { client: client as unknown as SupabaseClient, calls };
}

describe("createSupabaseRemote.pullSince", () => {
  it("filters by the signed-in user's id on the first pull", async () => {
    const { client, calls } = fakeClient();
    await createSupabaseRemote(client, "user-1").pullSince("sessions", null, 500);
    expect(calls).toContainEqual({ method: "eq", args: ["user_id", "user-1"] });
  });

  it("filters by user id on incremental pulls too", async () => {
    const { client, calls } = fakeClient();
    await createSupabaseRemote(client, "user-2").pullSince("sets", "2026-12-01T00:00:00Z", 500);
    expect(calls).toContainEqual({ method: "eq", args: ["user_id", "user-2"] });
    expect(calls).toContainEqual({ method: "gt", args: ["server_updated_at", "2026-12-01T00:00:00Z"] });
  });
});
