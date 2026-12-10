import { describe, expect, it } from "vitest";
import { addDaysKey, dateKeyIn, isoWithOffset, isValidTimeZone, parseHealthDate, parseNumber, parseQuantity, tsMicros } from "./parse";

const IST = "Asia/Kolkata";

describe("parseNumber", () => {
  it.each([
    [8234, 8234],
    ["8,234", 8234],
    ["8 234", 8234],
    ["72.4 kg", 72.4],
    ["72,4", 72.4],
    ["1.234,5", 1234.5],
    ["1,234.5", 1234.5],
    ["1,234,567", 1234567],
    ["0,500", 0.5],
    ["-3", -3],
    ["  12 steps", 12],
  ])("%j -> %j", (input, out) => expect(parseNumber(input)).toBeCloseTo(out as number));

  it("rejects non-numbers", () => {
    for (const v of ["", "abc", null, undefined, NaN, Infinity, {}]) expect(parseNumber(v)).toBeNull();
  });
});

describe("parseQuantity", () => {
  it("converts units to Dusk's fixed units", () => {
    expect(parseQuantity("160 lb", "kg")).toBeCloseTo(72.57, 2);
    expect(parseQuantity("72.4 kg", "kg")).toBe(72.4);
    expect(parseQuantity("3.1 mi", "km")).toBeCloseTo(4.989, 3);
    expect(parseQuantity("2,500 m", "km")).toBe(2.5);
    expect(parseQuantity("1000 kJ", "kcal")).toBeCloseTo(239.006, 3);
    expect(parseQuantity(0.18, "pct")).toBe(18);
    expect(parseQuantity("18 %", "pct")).toBe(18);
  });
});

describe("parseHealthDate", () => {
  it("date-only keeps the written day", () => {
    expect(parseHealthDate("2026-12-11", IST)).toMatchObject({ dateKey: "2026-12-11", dateOnly: true });
    expect(parseHealthDate("11 Dec 2026", IST)).toMatchObject({ dateKey: "2026-12-11", dateOnly: true });
  });

  it("ISO with offset is an instant", () => {
    const d = parseHealthDate("2026-12-11T07:42:00+05:30", IST)!;
    expect(new Date(d.ms).toISOString()).toBe("2026-12-11T02:12:00.000Z");
    expect(d.dateKey).toBe("2026-12-11");
    expect(parseHealthDate("2026-12-10T20:00:00Z", IST)!.dateKey).toBe("2026-12-11");
    expect(parseHealthDate("2026-12-11T07:42:00+0530", IST)!.ms).toBe(d.ms);
  });

  it("Shortcut text is wall-clock in the time zone", () => {
    const want = Date.parse("2026-12-11T02:12:00Z");
    expect(parseHealthDate("11 Dec 2026 at 7:42 AM", IST)!.ms).toBe(want);
    expect(parseHealthDate("11 Dec 2026 at 7:42 AM", IST)!.ms).toBe(want);
    expect(parseHealthDate("Dec 11, 2026 at 7:42 AM", IST)!.ms).toBe(want);
    expect(parseHealthDate("11 December 2026, 07:42", IST)!.ms).toBe(want);
    expect(parseHealthDate("2026-12-11 07:42", IST)!.ms).toBe(want);
    expect(parseHealthDate("11/12/2026 07:42", IST)!.ms).toBe(want);
    expect(parseHealthDate("12/13/2026", IST)!.dateKey).toBe("2026-12-13");
    expect(parseHealthDate("Dec 11, 2026 at 12:05 AM", IST)!.ms).toBe(Date.parse("2026-12-10T18:35:00Z"));
    expect(parseHealthDate("Dec 11, 2026 at 12:05 PM", IST)!.ms).toBe(Date.parse("2026-12-11T06:35:00Z"));
  });

  it("handles DST zones", () => {
    const d = parseHealthDate("Jul 1, 2026 at 9:00 AM", "America/New_York")!;
    expect(new Date(d.ms).toISOString()).toBe("2026-07-01T13:00:00.000Z");
  });

  it("rejects junk", () => {
    for (const v of ["", "yesterday", "2026-13-01", "31 Feb 2026", "Dec 11, 2026 at 25:00", null, {}]) expect(parseHealthDate(v, IST)).toBeNull();
  });
});

describe("time helpers", () => {
  it("formats ISO with the zone offset", () => {
    expect(isoWithOffset(Date.parse("2026-12-11T02:12:00Z"), IST)).toBe("2026-12-11T07:42:00+05:30");
    expect(isoWithOffset(Date.parse("2026-12-11T14:00:00Z"), "America/New_York")).toBe("2026-12-11T09:00:00-05:00");
    expect(isoWithOffset(Date.parse("2026-12-11T14:00:00Z"), "UTC")).toBe("2026-12-11T14:00:00+00:00");
  });
  it("day keys", () => {
    expect(dateKeyIn(Date.parse("2026-12-10T19:00:00Z"), IST)).toBe("2026-12-11");
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysKey("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("validates time zones", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });
  it("tsMicros keeps Postgres microseconds", () => {
    const a = tsMicros("2026-12-11T10:00:00.123456+00:00");
    const b = tsMicros("2026-12-11T10:00:00.123457+00:00");
    expect(b - a).toBe(1);
    expect(tsMicros("2026-12-11T10:00:00+00:00")).toBe(Date.parse("2026-12-11T10:00:00Z") * 1000);
    expect(tsMicros("2026-12-11T10:00:00.5Z")).toBe(Date.parse("2026-12-11T10:00:00Z") * 1000 + 500_000);
  });
});
