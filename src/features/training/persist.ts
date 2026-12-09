"use client";
/**
 * Debounced write registry for live inputs. Each field (key) writes at most every ~300 ms;
 * flush(key) on blur, flushAll() on visibilitychange / pagehide so nothing typed is lost.
 */
type Pending = { timer: ReturnType<typeof setTimeout>; fn: () => Promise<unknown> };

const pending = new Map<string, Pending>();
const inflight = new Map<string, Promise<unknown>>();

export const WRITE_DEBOUNCE_MS = 300;

export function schedule(key: string, fn: () => Promise<unknown>, delay = WRITE_DEBOUNCE_MS) {
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => void flush(key), delay);
  pending.set(key, { timer, fn });
}

export async function flush(key: string): Promise<void> {
  const p = pending.get(key);
  if (p) {
    clearTimeout(p.timer);
    pending.delete(key);
    const run = p.fn().catch((e) => console.error("save failed", key, e));
    inflight.set(key, run);
    await run;
    if (inflight.get(key) === run) inflight.delete(key);
    return;
  }
  await inflight.get(key);
}

export async function flushAll(): Promise<void> {
  await Promise.all([...new Set([...pending.keys(), ...inflight.keys()])].map((k) => flush(k)));
}

export const isPending = (key: string) => pending.has(key) || inflight.has(key);
