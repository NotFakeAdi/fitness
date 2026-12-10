import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FitnessDB, __setDb, getDb } from "../db";
import type { Food } from "../types";
import { archiveFood, createFood, deleteFood } from "./actions";
import { nutrientsFor } from "./totals";
import {
  barcodeKey, canUseServing, findFoodByBarcode, importOffProduct, lookupBarcode, mapSearchResponse,
  normalizeProduct, offCodeOf, offSourceNote, offToFoodFields, searchProducts, validateBarcode,
  type FetchLike, type OffRawProduct,
} from "./open-food-facts";

// ------------------------------------------------------------------ fixtures

const NUTELLA: OffRawProduct = {
  code: "3017620422003",
  product_name: "Nutella",
  brands: "Ferrero, Nutella",
  quantity: "400 g",
  serving_size: "15 g",
  serving_quantity: 15,
  nutrition_data_per: "100g",
  nutriments: {
    "energy-kcal_100g": 539, "energy-kj_100g": 2255, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9,
    "saturated-fat_100g": 10.6, sugars_100g: 56.3, salt_100g: 0.107, sodium_100g: 0.0428,
  },
};

const COLA: OffRawProduct = {
  code: "5449000000996",
  product_name: "Coca-Cola",
  brands: "Coca-Cola",
  quantity: "330 ml",
  serving_size: "330 ml",
  serving_quantity: 330,
  serving_quantity_unit: "ml",
  nutrition_data_per: "100g",
  nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0, sugars_100g: 10.6 },
};

const json = (status: number, body: unknown) =>
  ({ status, ok: status < 400, json: async () => body }) as unknown as Response;

function mockFetch(...responses: (Response | Error)[]) {
  const calls: string[] = [];
  const fn: FetchLike = vi.fn(async (url: string) => {
    calls.push(url);
    const r = responses.shift();
    if (!r) throw new Error("unexpected fetch");
    if (r instanceof Error) throw r;
    return r;
  });
  return { fn, calls };
}

// ------------------------------------------------------------------ barcodes

describe("validateBarcode", () => {
  it.each([
    ["3017620422003", "EAN-13"],
    ["96385074", "EAN-8"],
    ["036000291452", "UPC-A"],
    ["10012345678902", "GTIN-14"],
  ])("accepts %s (%s)", (code) => {
    expect(validateBarcode(code)).toEqual({ ok: true, code });
  });

  it("ignores spaces and dashes", () => {
    expect(validateBarcode(" 3017 6204-22003 ")).toEqual({ ok: true, code: "3017620422003" });
  });

  it("rejects a bad check digit", () => {
    const r = validateBarcode("3017620422004");
    expect(r.ok).toBe(false);
  });

  it.each(["", "301762042200", "1234567", "123456789", "123456789012345"])("rejects bad length %j", (code) => {
    expect(validateBarcode(code).ok).toBe(false);
  });

  it("rejects non-digits", () => {
    const r = validateBarcode("30176204220a3");
    expect(r).toEqual({ ok: false, reason: "A barcode is digits only" });
  });

  it("UPC-A and its EAN-13 form compare equal", () => {
    expect(barcodeKey("036000291452")).toBe(barcodeKey("0036000291452"));
    expect(barcodeKey("3017620422003")).not.toBe(barcodeKey("036000291452"));
  });
});

// ------------------------------------------------------------------ normalisation

describe("normalizeProduct", () => {
  it("maps a per-100 g product", () => {
    const p = normalizeProduct(NUTELLA)!;
    expect(p.name).toBe("Nutella");
    expect(p.brand).toBe("Ferrero");
    expect(p.baseUnit).toBe("g");
    expect(p.per100).toMatchObject({ calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9, fiber: null });
    expect(p.per100!.micros).toEqual({ sugar_g: 56.3, saturated_fat_g: 10.6, salt_g: 0.107, sodium_mg: 42.8 });
    expect(p.serving).toEqual({ qty: 15, unit: "g", label: "15 g" });
  });

  it("missing macros stay null, never 0", () => {
    const p = normalizeProduct({ code: "3017620422003", product_name: "Mystery", nutriments: { "energy-kcal_100g": 100 } })!;
    expect(p.per100).toMatchObject({ calories: 100, protein: null, carbs: null, fat: null, fiber: null });
    expect(p.per100!.micros).toEqual({});
  });

  it("no nutrition at all -> per100 null, fields all unknown", () => {
    const p = normalizeProduct({ code: "3017620422003", product_name: "Bare" })!;
    expect(p.per100).toBeNull();
    expect(p.perServing).toBeNull();
    const f = offToFoodFields(p);
    expect(f.nutrients).toEqual({ calories: null, protein: null, carbs: null, fat: null, fiber: null, micros: {} });
    expect(f.servingQty).toBe(100);
  });

  it("kJ-only energy is converted /4.184", () => {
    const p = normalizeProduct({ code: "3017620422003", nutriments: { "energy-kj_100g": 2255, proteins_100g: 6 } })!;
    expect(p.per100!.calories).toBeCloseTo(2255 / 4.184, 1);
    const q = normalizeProduct({ code: "3017620422003", nutriments: { energy_100g: 418.4 } })!;
    expect(q.per100!.calories).toBe(100);
  });

  it("prefers stated kcal over kJ", () => {
    const p = normalizeProduct({ code: "3017620422003", nutriments: { "energy-kcal_100g": 540, "energy-kj_100g": 2255 } })!;
    expect(p.per100!.calories).toBe(540);
  });

  it("parses numeric strings and drops negatives / impossible values", () => {
    const p = normalizeProduct({ code: "3017620422003", nutriments: { proteins_100g: "12,5", fat_100g: -1, carbohydrates_100g: 250, "energy-kcal_100g": 4000 } })!;
    expect(p.per100).toMatchObject({ protein: 12.5, fat: null, carbs: null, calories: null });
  });

  it("detects liquids from the pack quantity (ml)", () => {
    const p = normalizeProduct(COLA)!;
    expect(p.baseUnit).toBe("ml");
    expect(p.serving).toEqual({ qty: 330, unit: "ml", label: "330 ml" });
  });

  it("falls back to a placeholder name and needs a numeric code", () => {
    expect(normalizeProduct({ code: "3017620422003" })!.name).toBe("Product 3017620422003");
    expect(normalizeProduct({ code: "abc" })).toBeNull();
    expect(normalizeProduct(null)).toBeNull();
  });
});

describe("offToFoodFields", () => {
  it("per serving by default when a serving is stated: 15 g, scaled from per 100", () => {
    const p = normalizeProduct(NUTELLA)!;
    expect(canUseServing(p)).toBe(true);
    const f = offToFoodFields(p);
    expect(f).toMatchObject({ name: "Nutella", brand: "Ferrero", servingQty: 15, servingUnit: "g", servingGrams: null, source: "imported", sourceNote: "Open Food Facts · 3017620422003" });
    expect(f.nutrients.calories).toBeCloseTo(80.85, 6);
    expect(f.nutrients.protein).toBeCloseTo(0.945, 6);
    expect(f.nutrients.fiber).toBeNull();
    // logging 100 g gives the label's per-100 values back
    expect(nutrientsFor(f, 100, "g")!.calories).toBeCloseTo(539, 6);
    expect(nutrientsFor(f, 1, "serving")!.calories).toBeCloseTo(80.85, 6);
  });

  it("per 100 g when asked", () => {
    const f = offToFoodFields(normalizeProduct(NUTELLA)!, "100");
    expect(f).toMatchObject({ servingQty: 100, servingUnit: "g" });
    expect(f.nutrients).toMatchObject({ calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9, fiber: null });
  });

  it("per 100 g when there is no serving", () => {
    const f = offToFoodFields(normalizeProduct({ ...NUTELLA, serving_quantity: undefined, serving_size: undefined })!);
    expect(f).toMatchObject({ servingQty: 100, servingUnit: "g" });
  });

  it("liquids use ml (serving 330 ml or per 100 ml)", () => {
    const p = normalizeProduct(COLA)!;
    expect(offToFoodFields(p)).toMatchObject({ servingQty: 330, servingUnit: "ml" });
    expect(offToFoodFields(p).nutrients.calories).toBeCloseTo(138.6, 6);
    expect(offToFoodFields(p, "100")).toMatchObject({ servingQty: 100, servingUnit: "ml", nutrients: { calories: 42 } });
  });

  it("serving in a different unit than the values is not used (no density guessing)", () => {
    const p = normalizeProduct({ ...COLA, serving_size: "1 scoop (30 g)", serving_quantity: 30, serving_quantity_unit: "g" })!;
    expect(canUseServing(p)).toBe(false);
    expect(offToFoodFields(p)).toMatchObject({ servingQty: 100, servingUnit: "ml" });
  });

  it("per-serving data with a serving weight derives per 100 g", () => {
    const p = normalizeProduct({
      code: "3017620422003", product_name: "Bar", serving_quantity: 40, nutrition_data_per: "serving",
      nutriments: { "energy-kcal_serving": 200, proteins_serving: 20 },
    })!;
    expect(p.per100).toMatchObject({ calories: 500, protein: 50, carbs: null });
    const f = offToFoodFields(p);
    expect(f).toMatchObject({ servingQty: 40, servingUnit: "g" });
    expect(f.nutrients.calories).toBeCloseTo(200, 6);
    expect(f.nutrients.protein).toBeCloseTo(20, 6);
  });

  it("per-serving data without a serving weight -> 1 serving, values as stated", () => {
    const p = normalizeProduct({ code: "3017620422003", product_name: "Bar", nutriments: { "energy-kcal_serving": 200, fat_serving: 9 } })!;
    expect(p.per100).toBeNull();
    const f = offToFoodFields(p);
    expect(f).toMatchObject({ servingQty: 1, servingUnit: "serving", servingGrams: null });
    expect(f.nutrients).toMatchObject({ calories: 200, fat: 9, protein: null });
  });
});

// ------------------------------------------------------------------ network (mocked)

describe("lookupBarcode", () => {
  it("found: asks only for needed fields and identifies as Dusk", async () => {
    const m = mockFetch(json(200, { code: "3017620422003", status: 1, product: NUTELLA }));
    const r = await lookupBarcode("3017620422003", { fetchImpl: m.fn, online: true });
    expect(r.status).toBe("found");
    if (r.status === "found") expect(r.product.name).toBe("Nutella");
    expect(m.calls[0]).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017620422003\.json\?fields=code,/);
    expect(m.calls[0]).toContain("app_name=Dusk");
    expect(m.calls[0]).toContain("nutriments");
  });

  it("product not found (status 0 / 404)", async () => {
    const a = await lookupBarcode("96385074", { fetchImpl: mockFetch(json(404, { status: 0, status_verbose: "product not found" })).fn, online: true });
    expect(a).toEqual({ status: "not_found", code: "96385074" });
    const b = await lookupBarcode("96385074", { fetchImpl: mockFetch(json(200, { status: 0 })).fn, online: true });
    expect(b.status).toBe("not_found");
  });

  it("UPC-A retries with the EAN-13 form", async () => {
    const m = mockFetch(json(404, { status: 0 }), json(200, { status: 1, product: { ...NUTELLA, code: "0036000291452" } }));
    const r = await lookupBarcode("036000291452", { fetchImpl: m.fn, online: true });
    expect(r.status).toBe("found");
    expect(m.calls[1]).toContain("/product/0036000291452.json");
  });

  it("invalid barcodes never hit the network", async () => {
    const m = mockFetch();
    expect((await lookupBarcode("3017620422004", { fetchImpl: m.fn, online: true })).status).toBe("invalid");
    expect((await lookupBarcode("12ab", { fetchImpl: m.fn, online: true })).status).toBe("invalid");
    expect(m.fn).not.toHaveBeenCalled();
  });

  it("offline: no request; a failed request counts as offline", async () => {
    const m = mockFetch();
    expect(await lookupBarcode("3017620422003", { fetchImpl: m.fn, online: false })).toEqual({ status: "offline" });
    expect(m.fn).not.toHaveBeenCalled();
    const f = mockFetch(new TypeError("Failed to fetch"));
    expect(await lookupBarcode("3017620422003", { fetchImpl: f.fn, online: true })).toEqual({ status: "offline" });
  });

  it("rate limit / server error -> error, not 'not found'", async () => {
    expect((await lookupBarcode("3017620422003", { fetchImpl: mockFetch(json(429, null)).fn, online: true })).status).toBe("error");
    expect((await lookupBarcode("3017620422003", { fetchImpl: mockFetch(json(503, null)).fn, online: true })).status).toBe("error");
  });

  it("abort propagates", async () => {
    const err = Object.assign(new Error("aborted"), { name: "AbortError" });
    await expect(lookupBarcode("3017620422003", { fetchImpl: mockFetch(err).fn, online: true })).rejects.toThrow("aborted");
  });
});

describe("search", () => {
  it("maps results, drops products without nutrition, dedupes codes, caps the count", () => {
    const body = {
      count: 4,
      products: [
        NUTELLA,
        { code: "3017620422003", product_name: "Nutella again", nutriments: { "energy-kcal_100g": 539 } },
        { code: "4006381333931", product_name: "No data" },
        COLA,
        { code: "x", product_name: "Bad code", nutriments: { "energy-kcal_100g": 1 } },
      ],
    };
    const out = mapSearchResponse(body);
    expect(out.map((p) => p.name)).toEqual(["Nutella", "Coca-Cola"]);
    expect(mapSearchResponse(body, 1)).toHaveLength(1);
    expect(mapSearchResponse({ hits: [COLA] }).map((p) => p.code)).toEqual(["5449000000996"]);
    expect(mapSearchResponse(null)).toEqual([]);
  });

  it("searchProducts builds a capped, encoded query", async () => {
    const m = mockFetch(json(200, { products: [NUTELLA] }));
    const r = await searchProducts("  peanut & butter ", { fetchImpl: m.fn, online: true, limit: 50 });
    expect(r.status).toBe("ok");
    expect(m.calls[0]).toMatch(/^https:\/\/search\.openfoodfacts\.org\/search\?q=peanut%20%26%20butter&/);
    expect(m.calls[0]).toContain("page_size=20");
    expect(m.calls[0]).toContain("fields=code,");
  });

  it("search service hits with tag brands", async () => {
    const m = mockFetch(json(200, { hits: [{ ...NUTELLA, brands: ["xx:ferrero", "xx:nutella"] }, { ...COLA, brands: ["xx:FAGE"] }] }));
    const r = await searchProducts("nutella", { fetchImpl: m.fn, online: true });
    expect(r.status === "ok" && r.products.map((p) => p.brand)).toEqual(["Ferrero", "FAGE"]);
  });

  it("falls back to the legacy search when the search service fails", async () => {
    const m = mockFetch(json(503, null), json(200, { products: [NUTELLA] }));
    const r = await searchProducts("nutella", { fetchImpl: m.fn, online: true });
    expect(r.status === "ok" && r.products).toHaveLength(1);
    expect(m.calls[1]).toContain("world.openfoodfacts.org/cgi/search.pl?search_terms=nutella");
    expect(m.calls[1]).toContain("json=1");
  });

  it("searchProducts offline / failing quietly", async () => {
    const m = mockFetch();
    expect(await searchProducts("oats", { fetchImpl: m.fn, online: false })).toEqual({ status: "offline" });
    expect(m.fn).not.toHaveBeenCalled();
    expect(await searchProducts("oats", { fetchImpl: mockFetch(new TypeError("net"), new TypeError("net")).fn, online: true })).toEqual({ status: "offline" });
    expect((await searchProducts("oats", { fetchImpl: mockFetch(json(429, null), json(503, null)).fn, online: true })).status).toBe("error");
    expect(await searchProducts("   ", { fetchImpl: m.fn, online: true })).toEqual({ status: "ok", products: [] });
  });
});

// ------------------------------------------------------------------ dedupe + saving

describe("dedupe by barcode", () => {
  const base = { deletedAt: null, archived: false };

  it("offCodeOf reads the code from the source note", () => {
    expect(offCodeOf({ sourceNote: offSourceNote("3017620422003") })).toBe("3017620422003");
    expect(offCodeOf({ sourceNote: "pack photo 2026" })).toBeNull();
    expect(offCodeOf({ sourceNote: null })).toBeNull();
  });

  it("findFoodByBarcode: matches UPC/EAN forms, skips deleted, prefers live over archived", () => {
    const foods = [
      { ...base, id: "a", sourceNote: offSourceNote("0036000291452"), archived: true },
      { ...base, id: "b", sourceNote: offSourceNote("036000291452") },
      { ...base, id: "c", sourceNote: offSourceNote("3017620422003"), deletedAt: "2026-12-01T00:00:00.000Z" },
    ];
    expect(findFoodByBarcode(foods, "036000291452")?.id).toBe("b");
    expect(findFoodByBarcode(foods.slice(0, 1), "036000291452")?.id).toBe("a");
    expect(findFoodByBarcode(foods, "3017620422003")).toBeNull();
  });

  describe("importOffProduct (IndexedDB)", () => {
    beforeEach(() => { __setDb(new FitnessDB(`off-test-${Math.random()}`)); });
    afterEach(async () => {
      const db = getDb();
      db.close();
      await db.delete();
      __setDb(null);
    });

    it("saves once, then reuses the same food", async () => {
      const p = normalizeProduct(NUTELLA)!;
      const a = await importOffProduct(p);
      expect(a.created).toBe(true);
      expect(a.food).toMatchObject({ name: "Nutella", source: "imported", sourceNote: "Open Food Facts · 3017620422003", servingQty: 15 });
      const b = await importOffProduct(p, "100");
      expect(b.created).toBe(false);
      expect(b.food.id).toBe(a.food.id);
      expect(await getDb().foods.count()).toBe(1);
      // saved like any other food: queued for sync
      expect(await getDb().outbox.where("recordId").equals(a.food.id).count()).toBe(1);
    });

    it("brings an archived import back instead of duplicating", async () => {
      const p = normalizeProduct(COLA)!;
      const a = await importOffProduct(p);
      await archiveFood(a.food.id, true);
      const b = await importOffProduct(p);
      expect(b.food.id).toBe(a.food.id);
      expect(b.food.archived).toBe(false);
      expect(((await getDb().foods.get(a.food.id)) as Food).archived).toBe(false);
    });

    it("a deleted import is not reused; a hand-made food with the same name is left alone", async () => {
      await createFood({ name: "Nutella", brand: null, servingQty: 15, servingUnit: "g", servingGrams: null, nutrients: { calories: 80, protein: null, carbs: null, fat: null, fiber: null, micros: {} }, source: "label", sourceNote: null, favorite: false });
      const p = normalizeProduct(NUTELLA)!;
      const a = await importOffProduct(p);
      await deleteFood(a.food.id);
      const b = await importOffProduct(p);
      expect(b.created).toBe(true);
      expect(b.food.id).not.toBe(a.food.id);
      expect(await getDb().foods.count()).toBe(3);
    });
  });
});
