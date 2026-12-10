import { describe, expect, it } from "vitest";
import { compressPhoto, fitWithin, keepCompressed, skipCompression } from "./photo-compress";

describe("fitWithin", () => {
  it("scales the longest edge down to 1080 and keeps the aspect ratio", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1080, height: 810 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 810, height: 1080 });
    expect(fitWithin(2000, 2000)).toEqual({ width: 1080, height: 1080 });
  });
  it("never upscales", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1080, 500)).toEqual({ width: 1080, height: 500 });
  });
  it("handles extreme and invalid sizes", () => {
    expect(fitWithin(10_000, 5)).toEqual({ width: 1080, height: 1 });
    expect(fitWithin(0, 100)).toEqual({ width: 0, height: 0 });
    expect(fitWithin(Number.NaN, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe("keepCompressed", () => {
  it("only keeps a strictly smaller result", () => {
    expect(keepCompressed(1000, 400)).toBe(true);
    expect(keepCompressed(1000, 1000)).toBe(false);
    expect(keepCompressed(1000, 1200)).toBe(false);
    expect(keepCompressed(1000, null)).toBe(false);
    expect(keepCompressed(1000, 0)).toBe(false);
  });
});

describe("compressPhoto", () => {
  it("skips animated / vector formats", () => {
    expect(skipCompression("image/gif")).toBe(true);
    expect(skipCompression("image/jpeg")).toBe(false);
  });
  it("returns the original when it cannot decode (no DOM / bad data)", async () => {
    const blob = new Blob(["not an image"], { type: "image/jpeg" });
    expect(await compressPhoto(blob)).toBe(blob);
  });
});
