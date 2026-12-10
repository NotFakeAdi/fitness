import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RemoteError, createSupabaseRemote, isMissingTableError } from "./remote";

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

describe("isMissingTableError", () => {
  it("recognises PostgREST and Postgres 'no such table' errors only", () => {
    expect(isMissingTableError({ code: "PGRST205", message: "Could not find the table 'public.health_daily' in the schema cache" })).toBe(true);
    expect(isMissingTableError({ code: "42P01", message: 'relation "public.health_daily" does not exist' })).toBe(true);
    expect(isMissingTableError(new RemoteError("health_daily: x (PGRST205)", false, true))).toBe(true);
    expect(isMissingTableError({ code: "23503", message: "violates foreign key constraint" })).toBe(false);
    expect(isMissingTableError(new RemoteError("Failed to fetch", true))).toBe(false);
  });

  it("the Supabase adapter flags a missing table on pull", async () => {
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gt", "order", "limit"]) builder[m] = () => builder;
    builder.then = (resolve: (v: unknown) => void) =>
      resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.health_daily' in the schema cache" } });
    const client = { from: () => builder } as unknown as SupabaseClient;
    const err = await createSupabaseRemote(client, "u").pullSince("health_daily", null, 10).catch((e) => e);
    expect(isMissingTableError(err)).toBe(true);
  });
});
