import { describe, expect, it } from "vitest";
import { DEFAULT_NEXT, safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("keeps same-origin relative paths with query and hash", () => {
    expect(safeNextPath("/training/workout")).toBe("/training/workout");
    expect(safeNextPath("/food?tab=search#top")).toBe("/food?tab=search#top");
    expect(safeNextPath("/admin")).toBe("/admin");
  });

  it("falls back for empty, missing or absolute values", () => {
    for (const v of [null, undefined, "", "dashboard", "https://evil.com", "javascript:alert(1)", "http:/evil.com"]) {
      expect(safeNextPath(v)).toBe(DEFAULT_NEXT);
    }
  });

  it("blocks protocol-relative and parser tricks", () => {
    for (const v of ["//evil.com", "/\\evil.com", "\\/evil.com", "/\t/evil.com", "/\n/evil.com", "/\r//evil.com", "/\u0000/x"]) {
      expect(safeNextPath(v)).toBe(DEFAULT_NEXT);
    }
  });

  it("never sends the user back to auth pages", () => {
    expect(safeNextPath("/login")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/login?next=/x")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/auth/callback?code=1")).toBe(DEFAULT_NEXT);
  });

  it("caps the length", () => {
    expect(safeNextPath(`/${"a".repeat(2001)}`)).toBe(DEFAULT_NEXT);
  });
});
