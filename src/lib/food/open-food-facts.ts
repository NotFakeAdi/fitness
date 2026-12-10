import { getDb } from "../db";
import type { Food, FoodUnit, Nutrients } from "../types";
import { archiveFood, createFood, type FoodFields } from "./actions";

/**
 * Open Food Facts (free, open database) — barcode lookup and text search.
 *
 * Rules:
 *  - Only the fields we need are requested (`fields=`). The app identifies itself
 *    with `app_name=Dusk&app_version=1.0`, nothing personal is sent.
 *  - Values are mapped into the normal Food schema. Unknown stays null, never 0,
 *    and nothing is estimated: kJ -> kcal (/4.184) is the only conversion.
 *  - A picked product is saved as a normal local Food (source "imported",
 *    sourceNote "Open Food Facts · <code>"), so repeat logs work offline and sync.
 *    The code in sourceNote is also the dedupe key (it syncs; no schema change).
 */

export const OFF_BASE = "https://world.openfoodfacts.org";
export const OFF_APP = "app_name=Dusk&app_version=1.0";
export const OFF_NOTE_PREFIX = "Open Food Facts";
export const OFF_SEARCH_LIMIT = 20;

const FIELDS = [
  "code", "product_name", "product_name_en", "generic_name", "brands", "quantity",
  "product_quantity", "product_quantity_unit", "serving_size", "serving_quantity",
  "serving_quantity_unit", "nutrition_data_per", "nutriments", "image_front_small_url",
].join(",");

// ------------------------------------------------------------------ barcodes

export type BarcodeCheck = { ok: true; code: string } | { ok: false; reason: string };

/** GS1 check digit for the digits before it (works for EAN-8, UPC-A, EAN-13, GTIN-14). */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Validate a typed or scanned barcode: digits only (spaces/dashes ignored),
 * EAN-8 / UPC-A / EAN-13 / GTIN-14 length, correct check digit.
 */
export function validateBarcode(raw: string): BarcodeCheck {
  const code = (raw ?? "").replace(/[\s-]/g, "");
  if (!code) return { ok: false, reason: "Enter a barcode" };
  if (!/^\d+$/.test(code)) return { ok: false, reason: "A barcode is digits only" };
  if (![8, 12, 13, 14].includes(code.length)) return { ok: false, reason: "A barcode has 8, 12, 13 or 14 digits" };
  if (gs1CheckDigit(code.slice(0, -1)) !== Number(code[code.length - 1])) {
    return { ok: false, reason: "That barcode doesn't add up. Check the digits." };
  }
  return { ok: true, code };
}

/** Comparable form of a code: UPC-A 012345… and EAN-13 0012345… are the same product. */
export function barcodeKey(code: string): string {
  const digits = code.replace(/\D/g, "");
  const stripped = digits.replace(/^0+/, "");
  return stripped || digits;
}

export const offSourceNote = (code: string) => `${OFF_NOTE_PREFIX} · ${code}`;

/** The Open Food Facts code a saved food came from, if any. */
export function offCodeOf(food: Pick<Food, "sourceNote">): string | null {
  const m = /^Open Food Facts · (\d{4,14})\b/.exec(food.sourceNote ?? "");
  return m ? m[1] : null;
}

/** A live (not deleted) local food imported from this code. Archived foods count. */
export function findFoodByBarcode<F extends Pick<Food, "sourceNote" | "deletedAt" | "archived">>(foods: F[], code: string): F | null {
  const key = barcodeKey(code);
  let archived: F | null = null;
  for (const f of foods) {
    if (f.deletedAt) continue;
    const c = offCodeOf(f);
    if (!c || barcodeKey(c) !== key) continue;
    if (!f.archived) return f;
    archived ??= f;
  }
  return archived;
}

// ------------------------------------------------------------------ normalisation

/** Raw product shape (only what we read). OFF sometimes sends numbers as strings. */
export interface OffRawProduct {
  code?: string | number;
  _id?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string | string[];
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: Record<string, unknown>;
  image_front_small_url?: string;
}

/** A normalised Open Food Facts product. Nutrients per 100 g (or ml for liquids). */
export interface OffProduct {
  code: string;
  name: string;
  brand: string | null;
  /** "ml" for drinks (per 100 ml), else "g". */
  baseUnit: "g" | "ml";
  /** Values per 100 g/ml; null when OFF only has per-serving values without a serving weight. */
  per100: Nutrients | null;
  /** Values per serving, when OFF states them (used only if per100 is null). */
  perServing: Nutrients | null;
  /** Serving size, when stated. unit is g or ml. */
  serving: { qty: number; unit: "g" | "ml"; label: string | null } | null;
  quantityLabel: string | null;
  imageUrl: string | null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
const clean = (v: number) => round(v, 4); // strips float noise only
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Grams per 100 g can't exceed 100; kcal per 100 g can't exceed 900 (pure fat). Beyond that is bad data -> unknown. */
const capped = (v: number | null, max: number) => (v !== null && v <= max ? v : null);

function nutrientsFrom(n: Record<string, unknown>, suffix: "_100g" | "_serving", per100: boolean): Nutrients {
  const g = (k: string) => num(n[`${k}${suffix}`]);
  const max = (m: number) => (per100 ? m : Infinity);
  const kcal = g("energy-kcal");
  const kj = g("energy-kj") ?? g("energy"); // OFF's plain "energy" is in kJ
  const calories = capped(kcal ?? (kj !== null ? round(kj / 4.184, 1) : null), max(900));
  const micros: Record<string, number> = {};
  const sugar = capped(g("sugars"), max(100));
  const sat = capped(g("saturated-fat"), max(100));
  const salt = capped(g("salt"), max(100));
  const sodium = capped(g("sodium"), max(100));
  if (sugar !== null) micros.sugar_g = sugar;
  if (sat !== null) micros.saturated_fat_g = sat;
  if (salt !== null) micros.salt_g = salt;
  if (sodium !== null) micros.sodium_mg = clean(sodium * 1000);
  return {
    calories,
    protein: capped(g("proteins"), max(100)),
    carbs: capped(g("carbohydrates"), max(100)),
    fat: capped(g("fat"), max(100)),
    fiber: capped(g("fiber"), max(100)),
    micros,
  };
}

const anyKnown = (n: Nutrients | null) =>
  !!n && (n.calories !== null || n.protein !== null || n.carbs !== null || n.fat !== null || n.fiber !== null);

const LIQUID_RE = /\d\s*(ml|cl|dl|l|fl\.?\s*oz)\b/i;
const SOLID_RE = /\d\s*(g|kg|mg|oz|lb)\b/i;

function unitOf(u: unknown): "g" | "ml" | null {
  const s = typeof u === "string" ? u.trim().toLowerCase() : "";
  if (s === "g" || s === "gr" || s === "grams" || s === "kg") return "g";
  if (s === "ml" || s === "cl" || s === "dl" || s === "l") return "ml";
  return null;
}

function isLiquid(p: OffRawProduct): boolean {
  const per = (p.nutrition_data_per ?? "").toLowerCase();
  if (per.includes("ml")) return true;
  const pq = unitOf(p.product_quantity_unit);
  if (pq) return pq === "ml";
  const q = p.quantity ?? "";
  if (LIQUID_RE.test(q) && !SOLID_RE.test(q)) return true;
  return false;
}

function servingOf(p: OffRawProduct, base: "g" | "ml"): OffProduct["serving"] {
  const qty = num(p.serving_quantity);
  if (qty === null || qty <= 0) return null;
  const label = text(p.serving_size);
  let unit = unitOf(p.serving_quantity_unit);
  if (!unit && label) unit = LIQUID_RE.test(label) ? "ml" : SOLID_RE.test(label) ? "g" : null;
  return { qty, unit: unit ?? base, label };
}

/** Map one raw OFF product. null when it has no usable code. */
export function normalizeProduct(p: OffRawProduct | null | undefined): OffProduct | null {
  if (!p) return null;
  const code = String(p.code ?? p._id ?? "").trim();
  if (!/^\d{4,14}$/.test(code)) return null;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const baseUnit = isLiquid(p) ? "ml" : "g";
  const serving = servingOf(p, baseUnit);
  let per100: Nutrients | null = nutrientsFrom(n, "_100g", true);
  let perServing: Nutrients | null = nutrientsFrom(n, "_serving", false);
  if (!anyKnown(perServing)) perServing = null;
  if (!anyKnown(per100)) {
    // Per-serving data only: derive per 100 when the serving size is stated in the same unit.
    per100 = perServing && serving && serving.unit === baseUnit ? scaleNutrients(perServing, 100 / serving.qty) : null;
  }
  const name = text(p.product_name) ?? text(p.product_name_en) ?? text(p.generic_name) ?? `Product ${code}`;
  // "Ferrero, Nutella" (product API) or ["xx:ferrero", "xx:nutella"] (search service)
  const firstBrand = Array.isArray(p.brands) ? p.brands.find((b) => typeof b === "string" && b.trim()) : (p.brands ?? "").split(",")[0];
  const rawBrand = text(typeof firstBrand === "string" ? firstBrand.replace(/^[a-z]{2}:/, "") : null);
  // tags come lowercased ("ferrero"): capitalise those only, keep real casing ("FAGE", "dm Bio")
  const brand = rawBrand && rawBrand === rawBrand.toLowerCase() ? rawBrand.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : rawBrand;
  return {
    code, name, brand, baseUnit, per100, perServing, serving,
    quantityLabel: text(p.quantity),
    imageUrl: text(p.image_front_small_url),
  };
}

/** Multiply every known value. Unknown stays unknown. */
export function scaleNutrients(n: Nutrients, f: number): Nutrients {
  const s = (v: number | null) => (v === null ? null : clean(v * f));
  const micros: Record<string, number> = {};
  for (const [k, v] of Object.entries(n.micros)) micros[k] = clean(v * f);
  return { calories: s(n.calories), protein: s(n.protein), carbs: s(n.carbs), fat: s(n.fat), fiber: s(n.fiber), micros };
}

export type OffBasis = "serving" | "100";

/** Whether this product can be saved per serving (serving stated in the same unit as its values). */
export const canUseServing = (p: OffProduct) => !!p.serving && (p.per100 ? p.serving.unit === p.baseUnit : true);

/**
 * Food fields for a product.
 *  - basis "serving" (default when a serving is stated): default serving = the pack's serving
 *    in g/ml (e.g. 15 g), values scaled from per 100. Logs by serving, g and oz (or ml).
 *  - basis "100": per 100 g / 100 ml exactly as on the label.
 *  - per-serving values with no serving weight: 1 serving, values as stated.
 */
export function offToFoodFields(p: OffProduct, basis: OffBasis = canUseServing(p) ? "serving" : "100"): FoodFields {
  const common = {
    name: p.name.slice(0, 100),
    brand: p.brand ? p.brand.slice(0, 80) : null,
    source: "imported" as const,
    sourceNote: offSourceNote(p.code),
    favorite: false,
  };
  const empty: Nutrients = { calories: null, protein: null, carbs: null, fat: null, fiber: null, micros: {} };
  if (!p.per100 && p.perServing) {
    if (p.serving) {
      return { ...common, servingQty: round(p.serving.qty, 2), servingUnit: p.serving.unit as FoodUnit, servingGrams: null, nutrients: p.perServing };
    }
    return { ...common, servingQty: 1, servingUnit: "serving", servingGrams: null, nutrients: p.perServing };
  }
  const per100 = p.per100 ?? empty;
  if (basis === "serving" && p.serving && p.serving.unit === p.baseUnit && p.per100) {
    return {
      ...common,
      servingQty: round(p.serving.qty, 2),
      servingUnit: p.baseUnit,
      servingGrams: null,
      nutrients: scaleNutrients(per100, p.serving.qty / 100),
    };
  }
  return { ...common, servingQty: 100, servingUnit: p.baseUnit, servingGrams: null, nutrients: { ...per100, micros: { ...per100.micros } } };
}

// ------------------------------------------------------------------ network

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
interface NetOpts { signal?: AbortSignal; fetchImpl?: FetchLike; online?: boolean }

export const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

export type LookupResult =
  | { status: "found"; product: OffProduct }
  | { status: "not_found"; code: string }
  | { status: "invalid"; reason: string }
  | { status: "offline" }
  | { status: "error"; reason: string };

export const productUrl = (code: string) => `${OFF_BASE}/api/v2/product/${code}.json?fields=${FIELDS}&${OFF_APP}`;

/**
 * Text search uses OFF's search service (search.openfoodfacts.org, "search-a-licious"),
 * most-scanned first. The legacy cgi/search.pl is a fallback only: it is heavily rate
 * limited for anonymous clients (answers 503 after a few queries).
 */
export const OFF_SEARCH_BASE = "https://search.openfoodfacts.org";
export const searchUrl = (q: string, pageSize = OFF_SEARCH_LIMIT) =>
  `${OFF_SEARCH_BASE}/search?q=${encodeURIComponent(q)}&page_size=${pageSize}&sort_by=-unique_scans_n&langs=en&fields=${FIELDS}`;
export const legacySearchUrl = (q: string, pageSize = OFF_SEARCH_LIMIT) =>
  `${OFF_BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${pageSize}&fields=${FIELDS}&${OFF_APP}`;

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === "AbortError";

async function getJson(url: string, o: NetOpts): Promise<{ status: number; body: unknown } | "offline"> {
  const f = o.fetchImpl ?? (globalThis.fetch as FetchLike);
  let res: Response;
  try {
    res = await f(url, { signal: o.signal, headers: { Accept: "application/json" } });
  } catch (e) {
    if (isAbort(e)) throw e;
    return "offline"; // network failure: treat like offline, quietly
  }
  let body: unknown = null;
  try { body = await res.json(); } catch (e) { if (isAbort(e)) throw e; }
  return { status: res.status, body };
}

/** Look a barcode up. Validates first; never throws except on abort. */
export async function lookupBarcode(raw: string, o: NetOpts = {}): Promise<LookupResult> {
  const v = validateBarcode(raw);
  if (!v.ok) return { status: "invalid", reason: v.reason };
  if (o.online === false || (o.online === undefined && !isOnline())) return { status: "offline" };
  const tries = v.code.length === 12 ? [v.code, `0${v.code}`] : [v.code];
  for (const code of tries) {
    const r = await getJson(productUrl(code), o);
    if (r === "offline") return { status: "offline" };
    const body = r.body as { status?: number; product?: OffRawProduct } | null;
    if (r.status === 429) return { status: "error", reason: "Open Food Facts is busy. Try again in a minute." };
    if (r.status >= 400 && r.status !== 404) return { status: "error", reason: "Open Food Facts didn't answer. Try again later." };
    if (r.status === 404 || !body || body.status === 0 || !body.product) continue; // product not found
    const product = normalizeProduct({ ...body.product, code: body.product.code ?? code });
    if (product) return { status: "found", product };
  }
  return { status: "not_found", code: v.code };
}

export type SearchResult =
  | { status: "ok"; products: OffProduct[] }
  | { status: "offline" }
  | { status: "error"; reason: string };

/**
 * Text search. Products with no nutrition at all are dropped (nothing to log);
 * partly known products are kept and show unknowns as unknown.
 */
export async function searchProducts(query: string, o: NetOpts & { limit?: number } = {}): Promise<SearchResult> {
  const q = query.trim();
  if (!q) return { status: "ok", products: [] };
  if (o.online === false || (o.online === undefined && !isOnline())) return { status: "offline" };
  const limit = Math.min(o.limit ?? OFF_SEARCH_LIMIT, OFF_SEARCH_LIMIT);
  const usable = (r: Awaited<ReturnType<typeof getJson>>) => r !== "offline" && r.status < 400 && !!r.body;
  let r = await getJson(searchUrl(q, limit), o);
  if (!usable(r)) {
    const legacy = await getJson(legacySearchUrl(q, limit), o);
    if (usable(legacy) || r === "offline") r = legacy;
  }
  if (r === "offline") return { status: "offline" };
  if (r.status >= 400 || !r.body) return { status: "error", reason: r.status === 429 ? "busy" : "bad response" };
  return { status: "ok", products: mapSearchResponse(r.body, limit) };
}

/** Map a search response body (cgi/search.pl `products` or search-a-licious `hits`). */
export function mapSearchResponse(body: unknown, limit = OFF_SEARCH_LIMIT): OffProduct[] {
  const b = body as { products?: OffRawProduct[]; hits?: OffRawProduct[] } | null;
  const list = Array.isArray(b?.products) ? b.products : Array.isArray(b?.hits) ? b.hits : [];
  const out: OffProduct[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const p = normalizeProduct(raw);
    if (!p || !(anyKnown(p.per100) || anyKnown(p.perServing))) continue;
    const key = barcodeKey(p.code);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

// ------------------------------------------------------------------ saving

/**
 * Save a picked product as a normal local Food, or reuse the one already imported
 * from the same barcode (an archived one is brought back). Never creates duplicates.
 */
export async function importOffProduct(p: OffProduct, basis?: OffBasis): Promise<{ food: Food; created: boolean }> {
  const existing = findFoodByBarcode(await getDb().foods.toArray(), p.code);
  if (existing) {
    if (existing.archived) {
      const back = await archiveFood(existing.id, false);
      return { food: (back as Food | undefined) ?? { ...existing, archived: false }, created: false };
    }
    return { food: existing, created: false };
  }
  return { food: await createFood(offToFoodFields(p, basis)), created: true };
}

/** A local food for this barcode, if one was imported before (works offline). */
export async function localFoodForBarcode(code: string): Promise<Food | null> {
  return findFoodByBarcode(await getDb().foods.toArray(), code);
}
