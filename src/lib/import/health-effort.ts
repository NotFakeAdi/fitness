/**
 * Dusk's heart-rate effort score. This is Dusk's own number, computed from raw heart-rate samples;
 * it is NOT Bevel's "strain" or WHOOP's (neither is written to Apple Health).
 *
 * 1. Intensity of each sample:
 *      with a resting HR:    (hr - rest) / (max - rest)    (heart-rate reserve, Karvonen)
 *      without:              hr / max                      (% of max HR)
 * 2. Zones (Edwards): 1 = 50-60 %, 2 = 60-70 %, 3 = 70-80 %, 4 = 80-90 %, 5 = >= 90 %. Below 50 % counts nothing.
 *    Each sample holds until the next one, capped at MAX_GAP_SEC so watch dropouts are not counted.
 * 3. Edwards load = sum(minutes in zone z * z).
 * 4. Effort (0-21, log curve so long easy sessions don't run away):
 *      effort = 21 * ln(1 + load / 60) / ln(21)       (load 1200 = 21; clamped)
 *    Rough feel: 45 min easy lifting (~70) ~ 5.3, 60 min zone 2 (120) ~ 7.6, a hard hour (240) ~ 11, 2 h hard (500) ~ 15.
 */

export const MAX_GAP_SEC = 30;
/** Duration credited to the last sample in a window. */
export const LAST_SAMPLE_SEC = 5;
const ZONE_FLOORS = [0.5, 0.6, 0.7, 0.8, 0.9];

/** Zone (1-5) for one heart rate, 0 if below zone 1. */
export function zoneOf(hr: number, maxHr: number, restHr: number | null): number {
  const intensity = restHr != null && restHr > 0 && restHr < maxHr ? (hr - restHr) / (maxHr - restHr) : hr / maxHr;
  let z = 0;
  for (let i = 0; i < ZONE_FLOORS.length; i++) if (intensity >= ZONE_FLOORS[i]) z = i + 1;
  return z;
}

/**
 * Seconds in zones 1-5 from samples sorted by time (seconds), limited to [startSec, endSec].
 */
export function hrZoneSeconds(
  ts: ArrayLike<number>,
  bpm: ArrayLike<number>,
  startSec: number,
  endSec: number,
  maxHr: number,
  restHr: number | null,
): number[] {
  const zones = [0, 0, 0, 0, 0];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (t < startSec || t > endSec) continue;
    const next = i + 1 < ts.length ? ts[i + 1] : Infinity;
    const dur = Math.max(0, Math.min(next - t, MAX_GAP_SEC, endSec - t, next === Infinity ? LAST_SAMPLE_SEC : Infinity));
    const z = zoneOf(bpm[i], maxHr, restHr);
    if (z > 0) zones[z - 1] += dur;
  }
  return zones.map((s) => Math.round(s));
}

export function edwardsLoad(zonesSec: number[]): number {
  return zonesSec.reduce((sum, s, i) => sum + (s / 60) * (i + 1), 0);
}

export function effortFromLoad(load: number): number {
  if (!(load > 0)) return 0;
  const e = (21 * Math.log(1 + load / 60)) / Math.log(21);
  return Math.round(Math.min(21, e) * 10) / 10;
}

export function effortFromZones(zonesSec: number[]): number {
  return effortFromLoad(edwardsLoad(zonesSec));
}

/** Age-predicted max (220 - age) when known, never below what the data actually shows. */
export function resolveMaxHr(observedMax: number | null, age: number | null): number {
  const predicted = age != null && age > 5 && age < 110 ? 220 - age : null;
  if (observedMax != null && predicted != null) return Math.max(observedMax, predicted);
  return observedMax ?? predicted ?? 190;
}
