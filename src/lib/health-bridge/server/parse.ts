/**
 * Lenient parsing of what iOS Shortcuts sends: numbers as text ("8,234", "72.4 kg",
 * "1.234,5"), dates as ISO or Shortcut date text ("11 Dec 2026 at 7:42 AM").
 * Pure functions, no I/O.
 */

// ---------------------------------------------------------------- numbers

/**
 * "8,234" -> 8234, "72.4 kg" -> 72.4, "72,4" -> 72.4, "1.234,5" -> 1234.5, "1 234" -> 1234.
 * A single comma followed by exactly three digits is a thousands separator; otherwise a lone
 * comma is the decimal mark. Returns null for anything without a finite number.
 */
export function parseNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = v.replace(/[\s  ']/g, "").match(/^[-+]?[\d.,]*\d[\d.,]*/);
  if (!m) return null;
  let s = m[0];
  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas && dots) {
    // The later separator is the decimal mark.
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (commas === 1) {
    s = /,\d{3}$/.test(s) && !/^[-+]?0,/.test(s) ? s.replace(",", "") : s.replace(",", ".");
  } else if (commas > 1) {
    s = s.replace(/,/g, "");
  } else if (dots > 1) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** The unit text after the number, lowercased ("72.4 kg" -> "kg"). */
function unitOf(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/^[\s  ]*[-+]?[\d.,\s  ']*/, "").trim().toLowerCase();
}

export type Quantity = "count" | "kcal" | "km" | "kg" | "pct" | "bpm" | "ms" | "vo2";

/** Number in Dusk's fixed unit; converts common unit suffixes (lb, mi, m, kJ, %). */
export function parseQuantity(v: unknown, kind: Quantity): number | null {
  const n = parseNumber(v);
  if (n === null) return null;
  const u = unitOf(v);
  switch (kind) {
    case "kg":
      if (/^(lb|lbs|pounds?)\b/.test(u)) return n * 0.45359237;
      if (/^st\b|^stone/.test(u)) return n * 6.35029318;
      if (/^g\b|^grams?\b/.test(u)) return n / 1000;
      return n;
    case "km":
      if (/^(mi|miles?)\b/.test(u)) return n * 1.609344;
      if (/^(m|meters?|metres?)\b/.test(u)) return n / 1000;
      if (/^(ft|feet)\b/.test(u)) return n * 0.0003048;
      if (/^(yd|yards?)\b/.test(u)) return n * 0.0009144;
      return n;
    case "kcal":
      if (/^kj\b/.test(u)) return n * 0.239006;
      return n;
    case "pct":
      // Health can hand body fat as a fraction (0.18).
      return !u.startsWith("%") && n > 0 && n < 1 ? n * 100 : n;
    default:
      return n;
  }
}

export const round = (n: number, dp = 0) => Math.round(n * 10 ** dp) / 10 ** dp;

// ---------------------------------------------------------------- time zones

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function partsIn(ms: number, tz: string) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    dtfCache.set(tz, f);
  }
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, mo: o.month, d: o.day, h: o.hour === 24 ? 0 : o.hour, mi: o.minute, s: o.second };
}

/** Offset of `tz` from UTC at instant `ms`, in minutes (IST = +330). */
export function tzOffsetMin(ms: number, tz: string): number {
  const p = partsIn(ms, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** UTC ms of a wall-clock time in `tz` (DST gaps resolve forward). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let ms = guess - tzOffsetMin(guess, tz) * 60_000;
  ms = guess - tzOffsetMin(ms, tz) * 60_000;
  return ms;
}

const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");

/** "YYYY-MM-DD" of an instant in `tz`. */
export function dateKeyIn(ms: number, tz: string): string {
  const p = partsIn(ms, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

/** ISO 8601 with the zone's offset: "2026-12-11T07:42:00+05:30". */
export function isoWithOffset(ms: number, tz: string): string {
  const p = partsIn(ms, tz);
  const off = tzOffsetMin(ms, tz);
  const sign = off < 0 ? "-" : "+";
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}

/** UTC ms of local midnight at the start of `dateKey`. */
export function startOfDayUtc(dateKey: string, tz: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return zonedToUtc(y, m, d, 0, 0, 0, tz);
}

export function addDaysKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// ---------------------------------------------------------------- dates

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

export interface ParsedDate {
  /** UTC instant. A date-only input is local midnight in the time zone. */
  ms: number;
  /** Calendar day in the time zone (for date-only input, exactly the day written). */
  dateKey: string;
  /** True when the input had no time of day. */
  dateOnly: boolean;
}

function to24(h: number, ampm: string | undefined): number {
  if (!ampm) return h;
  const pm = /^p/i.test(ampm);
  if (h === 12) return pm ? 12 : 0;
  return pm ? h + 12 : h;
}

function validYmd(y: number, mo: number, d: number) {
  if (y < 1970 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/**
 * Parse ISO 8601 or Shortcut date text. Text without an offset is wall-clock time in `tz`.
 * Supported: "2026-12-11", "2026-12-11T07:42:00+05:30", "2026-12-11 07:42", "11 Dec 2026 at 7:42 AM",
 * "Dec 11, 2026 at 7:42 PM", "11 December 2026, 19:42", "11/12/2026 07:42" (day first unless the
 * second number is > 12). Returns null when the text is not a date.
 */
export function parseHealthDate(input: unknown, tz: string): ParsedDate | null {
  if (typeof input === "number" && Number.isFinite(input)) {
    // Epoch seconds or ms.
    const ms = input < 1e11 ? input * 1000 : input;
    return { ms, dateKey: dateKeyIn(ms, tz), dateOnly: false };
  }
  if (typeof input !== "string") return null;
  const s = input.replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s.length > 64) return null;

  let y: number, mo: number, d: number;
  let rest = "";

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    rest = m[4];
    // Full ISO with an explicit offset / Z: let Date parse the instant.
    const iso = rest.match(/^[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|[+-]\d{2}:?\d{2})$/i);
    if (iso && validYmd(y, mo, d)) {
      const off = iso[5].toUpperCase() === "Z" ? "Z" : iso[5].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
      const frac = iso[4] ? `.${iso[4].slice(0, 3).padEnd(3, "0")}` : "";
      const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${iso[1]}:${iso[2]}:${iso[3] ?? "00"}${frac}${off}`);
      if (!Number.isFinite(ms)) return null;
      return { ms, dateKey: dateKeyIn(ms, tz), dateOnly: false };
    }
    rest = rest.replace(/^T/i, " ");
  } else if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]{3,9})\.?,? (\d{4})(.*)$/))) {
    const mon = MONTHS[m[2].slice(0, m[2].toLowerCase().startsWith("sept") ? 4 : 3).toLowerCase()];
    if (!mon) return null;
    [y, mo, d] = [Number(m[3]), mon, Number(m[1])];
    rest = m[4];
  } else if ((m = s.match(/^(?:[A-Za-z]+,? )?([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})(.*)$/))) {
    const mon = MONTHS[m[1].slice(0, m[1].toLowerCase().startsWith("sept") ? 4 : 3).toLowerCase()];
    if (!mon) return null;
    [y, mo, d] = [Number(m[3]), mon, Number(m[2])];
    rest = m[4];
  } else if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(.*)$/))) {
    const a = Number(m[1]), b = Number(m[2]);
    [d, mo] = b > 12 && a <= 12 ? [b, a] : [a, b];
    y = Number(m[3]);
    rest = m[4];
  } else {
    return null;
  }
  if (!validYmd(y, mo, d)) return null;
  const dateKey = `${y}-${pad(mo)}-${pad(d)}`;

  rest = rest.replace(/^,?\s*(at\s+)?/i, "").trim();
  if (!rest) return { ms: zonedToUtc(y, mo, d, 0, 0, 0, tz), dateKey, dateOnly: true };

  const t = rest.match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\.\d+)?\s*([ap]\.?m\.?)?(?:\s*(Z|[+-]\d{2}:?\d{2}|GMT[+-]\d{1,2}(?::?\d{2})?))?$/i);
  if (!t) return null;
  const h = to24(Number(t[1]), t[4]?.replace(/\./g, ""));
  const mi = Number(t[2]), sec = Number(t[3] ?? 0);
  if (h > 23 || mi > 59 || sec > 59) return null;
  if (t[5]) {
    let off = t[5].toUpperCase();
    if (off.startsWith("GMT")) {
      const g = off.slice(3).match(/^([+-])(\d{1,2})(?::?(\d{2}))?$/)!;
      off = `${g[1]}${pad(Number(g[2]))}:${g[3] ?? "00"}`;
    } else if (off !== "Z") {
      off = off.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
    }
    const ms = Date.parse(`${dateKey}T${pad(h)}:${pad(mi)}:${pad(sec)}${off}`);
    if (!Number.isFinite(ms)) return null;
    return { ms, dateKey: dateKeyIn(ms, tz), dateOnly: false };
  }
  const ms = zonedToUtc(y, mo, d, h, mi, sec, tz);
  return { ms, dateKey, dateOnly: false };
}

/** Day of a daily value: the date written (date-only) or the instant's day in `tz`. */
export function dayOf(input: unknown, tz: string): string | null {
  return parseHealthDate(input, tz)?.dateKey ?? null;
}

// ---------------------------------------------------------------- Postgres timestamps

/**
 * Microsecond-precision sort key for a Postgres timestamptz string
 * ("2026-12-11T10:00:00.123456+00:00"). Date.parse would drop the microseconds, which
 * would make a cursor re-send the row it points at.
 */
export function tsMicros(v: string): number {
  const m = v.match(/\.(\d+)/);
  const base = Date.parse(v.replace(/\.(\d+)/, ""));
  const frac = m ? Number(m[1].slice(0, 6).padEnd(6, "0")) : 0;
  return base * 1000 + frac;
}
