import { describe, expect, it } from "vitest";
import {
  banDurationFor,
  broadcastSchema,
  checkAccessChange,
  dayRangeToIso,
  filtersToQuery,
  pageRange,
  parseAdminFilters,
  parseDay,
  sanitizeSearch,
  setUserAccessSchema,
} from "./filters";

describe("parseAdminFilters", () => {
  it("defaults everything", () => {
    expect(parseAdminFilters({})).toEqual({ tab: "activity", action: null, email: null, q: null, from: null, to: null, page: 0 });
  });

  it("accepts valid values and rejects junk", () => {
    const f = parseAdminFilters({ tab: "errors", action: "login", email: "  a@b.co ", q: "boom", from: "2026-12-01", to: "2026-12-05", page: "3" });
    expect(f).toEqual({ tab: "errors", action: "login", email: "a@b.co", q: "boom", from: "2026-12-01", to: "2026-12-05", page: 3 });
    const bad = parseAdminFilters({ tab: "users", action: "drop_table", from: "2026-02-30", to: "yesterday", page: "-2" });
    expect(bad).toMatchObject({ tab: "activity", action: null, from: null, to: null, page: 0 });
  });

  it("takes the first of repeated params and swaps a reversed range", () => {
    const f = parseAdminFilters({ tab: ["feedback", "errors"], from: "2026-12-09", to: "2026-12-01" });
    expect(f.tab).toBe("feedback");
    expect([f.from, f.to]).toEqual(["2026-12-01", "2026-12-09"]);
  });

  it("round-trips through filtersToQuery", () => {
    const f = parseAdminFilters({ tab: "feedback", email: "x@y.z", from: "2026-01-01", page: "2" });
    const sp = Object.fromEntries(new URLSearchParams(filtersToQuery(f).slice(1)));
    expect(parseAdminFilters(sp)).toEqual(f);
    expect(filtersToQuery(parseAdminFilters({}))).toBe("");
  });
});

describe("dates and paging", () => {
  it("parseDay only accepts real dates", () => {
    expect(parseDay("2024-02-29")).toBe("2024-02-29");
    expect(parseDay("2025-02-29")).toBeNull();
    expect(parseDay("2025-1-1")).toBeNull();
  });

  it("dayRangeToIso makes the end exclusive on the next day", () => {
    expect(dayRangeToIso("2026-12-01", "2026-12-31")).toEqual({ gte: "2026-12-01T00:00:00.000Z", lt: "2027-01-01T00:00:00.000Z" });
    expect(dayRangeToIso(null, null)).toEqual({ gte: null, lt: null });
  });

  it("pageRange is inclusive", () => {
    expect(pageRange(0)).toEqual({ from: 0, to: 49 });
    expect(pageRange(2, 10)).toEqual({ from: 20, to: 29 });
    expect(pageRange(-1)).toEqual({ from: 0, to: 49 });
  });
});

describe("sanitizeSearch", () => {
  it("strips wildcards and PostgREST separators", () => {
    expect(sanitizeSearch("50%_off,(now).*")).toBe("50 off now");
    expect(sanitizeSearch(' a:"b" ')).toBe("a b");
    expect(sanitizeSearch("%%,,")).toBeNull();
    expect(sanitizeSearch(null)).toBeNull();
  });
});

describe("action input schemas", () => {
  it("broadcast trims, clears empty and caps length", () => {
    expect(broadcastSchema.parse("  hello  ")).toBe("hello");
    expect(broadcastSchema.parse("   ")).toBeNull();
    expect(broadcastSchema.parse(null)).toBeNull();
    expect(broadcastSchema.safeParse("x".repeat(501)).success).toBe(false);
    expect(broadcastSchema.safeParse(` ${"x".repeat(500)} `).success).toBe(true);
  });

  it("setUserAccess needs a uuid and a known status", () => {
    const id = "6f1c2a9e-1b7d-4c3e-9a51-0f2b8d7e6c4a";
    expect(setUserAccessSchema.safeParse({ userId: id, status: "revoked" }).success).toBe(true);
    expect(setUserAccessSchema.safeParse({ userId: "nope", status: "revoked" }).success).toBe(false);
    expect(setUserAccessSchema.safeParse({ userId: id, status: "deleted" }).success).toBe(false);
  });

  it("maps status to ban duration", () => {
    expect(banDurationFor("revoked")).toBe("876000h");
    expect(banDurationFor("active")).toBe("none");
  });
});

describe("checkAccessChange", () => {
  const me = "me";
  it("refuses revoking yourself", () => {
    const r = checkAccessChange({ actorId: me, target: { id: me, role: "admin", status: "active" }, next: "revoked", activeAdminCount: 3 });
    expect(r).toEqual({ ok: false, error: "You cannot revoke your own access." });
  });

  it("refuses revoking the last active admin", () => {
    const r = checkAccessChange({ actorId: me, target: { id: "other", role: "admin", status: "active" }, next: "revoked", activeAdminCount: 1 });
    expect(r.ok).toBe(false);
  });

  it("allows revoking an admin when another stays, and any user", () => {
    expect(checkAccessChange({ actorId: me, target: { id: "a2", role: "admin", status: "active" }, next: "revoked", activeAdminCount: 2 }).ok).toBe(true);
    expect(checkAccessChange({ actorId: me, target: { id: "u", role: "user", status: "active" }, next: "revoked", activeAdminCount: 1 }).ok).toBe(true);
  });

  it("always allows restoring, refuses a missing user", () => {
    expect(checkAccessChange({ actorId: me, target: { id: me, role: "admin", status: "revoked" }, next: "active", activeAdminCount: 0 }).ok).toBe(true);
    expect(checkAccessChange({ actorId: me, target: null, next: "active", activeAdminCount: 1 }).ok).toBe(false);
  });
});
