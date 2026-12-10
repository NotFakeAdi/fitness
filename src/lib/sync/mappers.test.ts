import { describe, expect, it } from "vitest";
import { MAPPERS, fromRow, sameContent, toRow, type BaseRow } from "./mappers";
import { SYNC_TABLES } from "./tables";
import { FIXTURES } from "./test-utils";

/** Postgres renders timestamptz as "+00:00" with microseconds; the mapper must normalise. */
function asPostgres(row: BaseRow): BaseRow {
  const out: Record<string, unknown> = { ...row, user_id: "u1", device_id: "dev", server_updated_at: "2026-02-01T00:00:00.123456+00:00" };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)) out[k] = v.replace(/\.(\d{3})Z$/, ".$1000+00:00");
  }
  return out as unknown as BaseRow;
}

describe("mappers", () => {
  it("cover every synced table", () => {
    expect(Object.keys(MAPPERS).sort()).toEqual([...SYNC_TABLES].sort());
  });

  for (const table of SYNC_TABLES) {
    it(`${table}: camel -> snake -> camel round trip`, () => {
      const rec = FIXTURES[table];
      const row = toRow(table, rec);
      // snake_case only, no server-owned columns
      for (const k of Object.keys(row)) expect(k).toMatch(/^[a-z0-9_]+$/);
      expect(row).not.toHaveProperty("user_id");
      expect(row).not.toHaveProperty("server_updated_at");
      expect(fromRow(table, row)).toEqual(rec);
    });

    it(`${table}: survives Postgres timestamp formatting`, () => {
      const rec = FIXTURES[table];
      const back = fromRow(table, asPostgres(toRow(table, rec)));
      expect(back).toEqual(rec);
      expect(sameContent(table, rec, back)).toBe(true);
    });
  }

  it("settings: gym rides inside the training column and legacy rows have none", () => {
    const row = MAPPERS.settings.toRow(FIXTURES.settings);
    expect(row.training.gym).toEqual(FIXTURES.settings.gym);
    expect(row).not.toHaveProperty("gym");
    const { gym: _gym, ...legacy } = FIXTURES.settings;
    void _gym;
    const back = MAPPERS.settings.fromRow(MAPPERS.settings.toRow(legacy));
    expect(back).not.toHaveProperty("gym");
    expect(back.training).toEqual(legacy.training);
  });

  it("maps reserved words and nested nutrients to typed columns", () => {
    const set = MAPPERS.sets.toRow(FIXTURES.sets);
    expect(set.sort_order).toBe(1);
    const entry = MAPPERS.foodEntries.toRow(FIXTURES.foodEntries);
    expect(entry.group_label).toBe("morning");
    expect(entry.client_op_id).toBe("op-1");
    const food = MAPPERS.foods.toRow(FIXTURES.foods);
    expect(food.calories).toBe(72);
    expect(food.fiber).toBeNull();
    expect(food.micros).toEqual({ sodium_mg: 71 });
  });

  it("sameContent ignores metadata but sees data changes", () => {
    const a = FIXTURES.bodyweights;
    expect(sameContent("bodyweights", a, { ...a, rev: 9, updatedAt: "2026-03-01T00:00:00.000Z" })).toBe(true);
    const changed: typeof a = { ...a, weightKg: 82.5 };
    expect(sameContent("bodyweights", a, changed)).toBe(false);
    expect(sameContent("bodyweights", a, { ...a, deletedAt: "2026-03-01T00:00:00.000Z" })).toBe(false);
  });
});
