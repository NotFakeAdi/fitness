/**
 * Small, dependency-free statistics helpers used by the progress analytics.
 * Every function returns null rather than a made-up number when there is not
 * enough data to answer.
 */

export function mean(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Mean of the non-null values, or null if there are none. */
export function meanOf(xs: readonly (number | null | undefined)[]): number | null {
  return mean(xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x)));
}

export interface Regression {
  slope: number;
  intercept: number;
  /** Coefficient of determination, 0..1 (1 when every point is on the line). */
  r2: number;
  n: number;
  at: (x: number) => number;
}

/**
 * Ordinary least squares fit y = slope * x + intercept.
 * Needs at least two points with different x values.
 */
export function linearRegression(points: readonly { x: number; y: number }[]): Regression | null {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of points) {
    const dx = p.x - mx, dy = p.y - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2, n, at: (x: number) => slope * x + intercept };
}

/**
 * Exponentially weighted moving average. alpha in (0, 1]; larger reacts faster.
 * The first output equals the first input.
 */
export function ewma(values: readonly number[], alpha = 0.1): number[] {
  const out: number[] = [];
  let prev: number | null = null;
  for (const v of values) {
    prev = prev === null ? v : alpha * v + (1 - alpha) * prev;
    out.push(prev);
  }
  return out;
}

/** Percentage change from a to b (b - a) / a * 100, null when a is 0 or missing. */
export function pctChange(a: number | null | undefined, b: number | null | undefined): number | null {
  if (a === null || a === undefined || b === null || b === undefined || a === 0) return null;
  return ((b - a) / a) * 100;
}

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function groupBy<T, K extends string>(xs: readonly T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    const arr = m.get(k);
    if (arr) arr.push(x);
    else m.set(k, [x]);
  }
  return m;
}
