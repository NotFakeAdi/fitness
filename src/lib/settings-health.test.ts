import { describe, expect, it } from "vitest";
import { defaultSettings } from "./settings";
import { showInhalerCheck, usesInhaler } from "./settings-health";

describe("usesInhaler", () => {
  it("is false for new installs (explicit in defaults)", () => {
    const s = defaultSettings("2026-12-10T00:00:00.000Z");
    expect(s.profile.usesInhaler).toBe(false);
    expect(usesInhaler(s)).toBe(false);
    expect(showInhalerCheck(s)).toBe(false);
  });

  it("is true for settings rows from before the field existed", () => {
    const s = defaultSettings("2026-12-10T00:00:00.000Z");
    const legacy = { ...s, profile: { name: null, birthDate: null, sex: null, heightCm: null } };
    expect(usesInhaler(legacy)).toBe(true);
    expect(showInhalerCheck(legacy)).toBe(true);
  });

  it("follows the user's choice and the reminder switch", () => {
    const s = defaultSettings("2026-12-10T00:00:00.000Z");
    const on = { ...s, profile: { ...s.profile, usesInhaler: true } };
    expect(showInhalerCheck(on)).toBe(true);
    expect(showInhalerCheck({ ...on, notifications: { ...on.notifications, inhalerReminder: false } })).toBe(false);
  });

  it("treats missing settings (still loading) as the legacy default", () => {
    expect(usesInhaler(undefined)).toBe(true);
  });
});
