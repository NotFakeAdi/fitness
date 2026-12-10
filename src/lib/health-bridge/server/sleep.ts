import { dateKeyIn } from "./parse";

export interface SleepSegment {
  startMs: number;
  endMs: number;
  stage?: string;
}

/** In bed / awake are not sleep. "Asleep", "Core", "Deep", "REM", "Asleep (Unspecified)" and no stage are. */
export function isAsleepStage(stage: string | undefined | null): boolean {
  if (!stage) return true;
  const s = stage.toLowerCase().replace(/[^a-z]/g, "");
  return !(s.includes("awake") || s.includes("inbed") || s === "bed");
}

/**
 * Minutes asleep per night, keyed by the date the sleep ends (wake date) in `tz`.
 * Overlapping or touching asleep segments (several sources, stage + "Asleep" duplicates)
 * are merged first so nothing counts twice. A merged block belongs to the day its end falls on.
 * Segments longer than 24 h or ending before they start are ignored.
 */
export function sleepMinutesByDay(segments: SleepSegment[], tz: string): Map<string, number> {
  const ok = segments
    .filter((s) => isAsleepStage(s.stage) && Number.isFinite(s.startMs) && Number.isFinite(s.endMs))
    .filter((s) => s.endMs > s.startMs && s.endMs - s.startMs <= 24 * 3_600_000)
    .sort((a, b) => a.startMs - b.startMs);

  const merged: { a: number; b: number }[] = [];
  for (const s of ok) {
    const last = merged[merged.length - 1];
    if (last && s.startMs <= last.b) last.b = Math.max(last.b, s.endMs);
    else merged.push({ a: s.startMs, b: s.endMs });
  }

  const out = new Map<string, number>();
  for (const m of merged) {
    const key = dateKeyIn(m.b, tz);
    out.set(key, (out.get(key) ?? 0) + (m.b - m.a) / 60_000);
  }
  for (const [k, v] of out) out.set(k, Math.round(v));
  return out;
}
