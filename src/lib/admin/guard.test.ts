import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkAdmin } from "./guard";

function mockClient(opts: { user?: { id: string; email?: string } | null; authError?: boolean; profile?: { role: string; status: string } | null; profileError?: boolean }) {
  const maybeSingle = vi.fn(async () => ({ data: opts.profile ?? null, error: opts.profileError ? { message: "boom" } : null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const getUser = vi.fn(async () => ({ data: { user: opts.user ?? null }, error: opts.authError ? { message: "bad jwt" } : null }));
  return { client: { auth: { getUser }, from } as unknown as SupabaseClient, from, eq };
}

describe("checkAdmin", () => {
  it("fails when Supabase is not configured", async () => {
    expect(await checkAdmin(null)).toMatchObject({ ok: false });
  });

  it("fails when signed out or the token is invalid", async () => {
    expect(await checkAdmin(mockClient({ user: null }).client)).toEqual({ ok: false, error: "You are not signed in." });
    expect(await checkAdmin(mockClient({ user: { id: "u1" }, authError: true }).client)).toEqual({ ok: false, error: "You are not signed in." });
  });

  it("fails for non-admins, revoked admins and missing profiles", async () => {
    const user = { id: "u1" };
    expect((await checkAdmin(mockClient({ user, profile: { role: "user", status: "active" } }).client)).ok).toBe(false);
    expect((await checkAdmin(mockClient({ user, profile: { role: "admin", status: "revoked" } }).client)).ok).toBe(false);
    expect((await checkAdmin(mockClient({ user, profile: null }).client)).ok).toBe(false);
    expect((await checkAdmin(mockClient({ user, profile: { role: "admin", status: "active" }, profileError: true }).client)).ok).toBe(false);
  });

  it("passes an active admin and reads their own profile row", async () => {
    const m = mockClient({ user: { id: "u1", email: "a@b.co" }, profile: { role: "admin", status: "active" } });
    expect(await checkAdmin(m.client)).toEqual({ ok: true, userId: "u1", email: "a@b.co" });
    expect(m.from).toHaveBeenCalledWith("profiles");
    expect(m.eq).toHaveBeenCalledWith("id", "u1");
  });
});
