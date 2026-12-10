import { describe, expect, it } from "vitest";
import { SYNC_POLICY, backoffDelay, debounceDelay, shouldAutoSync, type GateInput } from "./schedule";

const NOW = 1_000_000_000;
const gate = (p: Partial<GateInput>): GateInput => ({
  reason: "write", force: false, now: NOW, retryAt: null, hidden: false, pending: 1, lastAttemptAt: null, ...p,
});

describe("sync policy", () => {
  it("is gentle on the free tier", () => {
    expect(SYNC_POLICY.writeDebounceMs).toBeGreaterThanOrEqual(5_000);
    expect(SYNC_POLICY.foregroundMinGapMs).toBeGreaterThanOrEqual(60_000);
    expect(SYNC_POLICY.intervalMs).toBeGreaterThanOrEqual(5 * 60_000);
    expect(SYNC_POLICY.backoffCapMs).toBe(15 * 60_000);
  });
});

describe("debounceDelay", () => {
  it("waits the quiet period after each write", () => {
    expect(debounceDelay(NOW, NOW)).toBe(5_000);
    expect(debounceDelay(NOW, NOW + 20_000)).toBe(5_000);
  });
  it("never lets a burst wait past the max", () => {
    expect(debounceDelay(NOW, NOW + 57_000)).toBe(3_000);
    expect(debounceDelay(NOW, NOW + 90_000)).toBe(0);
  });
  it("honours a shorter quiet period", () => {
    expect(debounceDelay(NOW, NOW, 1_000)).toBe(1_000);
  });
});

describe("backoffDelay", () => {
  it("doubles from ~2 s and caps at 15 min", () => {
    expect(backoffDelay(1, () => 1)).toBe(2_000);
    expect(backoffDelay(2, () => 1)).toBe(4_000);
    expect(backoffDelay(10, () => 1)).toBe(900_000);
    expect(backoffDelay(100, () => 0)).toBe(450_000);
  });
});

describe("shouldAutoSync", () => {
  it("forced triggers always run", () => {
    expect(shouldAutoSync(gate({ force: true, retryAt: NOW + 60_000, lastAttemptAt: NOW }))).toBe(true);
  });
  it("respects the failure backoff", () => {
    expect(shouldAutoSync(gate({ retryAt: NOW + 1 }))).toBe(false);
    expect(shouldAutoSync(gate({ reason: "retry", retryAt: NOW }))).toBe(true);
  });
  it("throttles visibility and interval triggers to one per minute", () => {
    expect(shouldAutoSync(gate({ reason: "visible", lastAttemptAt: NOW - 30_000 }))).toBe(false);
    expect(shouldAutoSync(gate({ reason: "visible", lastAttemptAt: NOW - 60_000 }))).toBe(true);
    expect(shouldAutoSync(gate({ reason: "interval", lastAttemptAt: NOW - 10_000 }))).toBe(false);
    expect(shouldAutoSync(gate({ reason: "write", lastAttemptAt: NOW - 1_000 }))).toBe(true);
  });
  it("skips background work in a hidden tab with nothing to push", () => {
    expect(shouldAutoSync(gate({ reason: "interval", hidden: true, pending: 0 }))).toBe(false);
    expect(shouldAutoSync(gate({ reason: "retry", hidden: true, pending: 0 }))).toBe(false);
    expect(shouldAutoSync(gate({ reason: "retry", hidden: true, pending: 2 }))).toBe(true);
  });
});
