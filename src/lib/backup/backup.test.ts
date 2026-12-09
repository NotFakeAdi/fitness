import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../db";
import { SYNC_TABLES } from "../sync/tables";
import { FIXTURES, freshDb } from "../sync/test-utils";
import type { SyncedRecord } from "../types";
import { base64ToBytes, bytesToBase64, exportBackup, previewRestore, restoreBackup } from "./backup";
import { toCsv, csvFood } from "./csv";
import { parseBackup, parseBackupText } from "./schema";
import { localTable } from "../sync/outbox";

beforeEach(() => {
  freshDb();
});

async function seedAll() {
  for (const t of SYNC_TABLES) await localTable(t).put(FIXTURES[t] as unknown as SyncedRecord);
}

describe("backup", () => {
  it("export -> import round trip preserves every record", async () => {
    await seedAll();
    await getDb().bodyweights.put({ ...FIXTURES.bodyweights, id: "deleted-one", deletedAt: "2026-01-06T00:00:00.000Z" });
    const file = await exportBackup();
    const text = JSON.stringify(file);

    freshDb(); // a new, empty device
    const parsed = parseBackupText(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const preview = await previewRestore(parsed.backup);
    expect(preview.find((p) => p.table === "bodyweights")).toMatchObject({ inBackup: 2, added: 2, updated: 0, skipped: 0 });

    await restoreBackup(parsed.backup);
    for (const t of SYNC_TABLES) {
      expect(await localTable(t).get(FIXTURES[t].id)).toEqual(FIXTURES[t]);
    }
    expect((await getDb().bodyweights.get("deleted-one"))?.deletedAt).toBe("2026-01-06T00:00:00.000Z");
    // Restored rows are queued so they sync.
    expect(await getDb().outbox.count()).toBe(SYNC_TABLES.length + 1);
  });

  it("merge keeps the newer version (rev / updatedAt)", async () => {
    const older = { ...FIXTURES.bodyweights, weightKg: 80, rev: 3, updatedAt: "2026-01-05T09:00:00.000Z" };
    const newer = { ...FIXTURES.bodyweights, weightKg: 81, rev: 5, updatedAt: "2026-01-07T09:00:00.000Z" };

    // Local is newer than the backup -> local kept.
    await getDb().bodyweights.put(newer);
    const backupOld = { ...(await exportBackup()), tables: { bodyweights: [older] } };
    const r1 = await restoreBackup(backupOld);
    expect(r1[0]).toMatchObject({ updated: 0, skipped: 1 });
    expect((await getDb().bodyweights.get(newer.id))?.weightKg).toBe(81);
    expect(await getDb().outbox.count()).toBe(0);

    // Backup is newer than local -> backup wins, rev never goes backwards, op queued.
    await getDb().bodyweights.put({ ...older, rev: 6 });
    const r2 = await restoreBackup({ ...backupOld, tables: { bodyweights: [newer] } });
    expect(r2[0]).toMatchObject({ updated: 1 });
    const rec = await getDb().bodyweights.get(newer.id);
    expect(rec?.weightKg).toBe(81);
    expect(rec?.rev).toBe(7);
    const ops = await getDb().outbox.toArray();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ table: "bodyweights", recordId: newer.id, rev: 7 });
  });

  it("rejects unknown versions and other files", () => {
    expect(parseBackup({ format: "dusk-backup", version: 2, tables: {} })).toMatchObject({ ok: false });
    const v2 = parseBackup({ format: "dusk-backup", version: 2, tables: {} });
    if (!v2.ok) expect(v2.error).toMatch(/newer version/);
    expect(parseBackup({ hello: "world" })).toMatchObject({ ok: false });
    expect(parseBackupText("not json")).toMatchObject({ ok: false });
    const bad = parseBackup({
      format: "dusk-backup", version: 1, exportedAt: "2026-01-01T00:00:00.000Z", includesPhotos: false,
      tables: { bodyweights: [{ id: "x", rev: "one" }] },
    });
    expect(bad.ok).toBe(false);
  });

  it("base64 helpers round trip binary data", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 128, 64]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });
});

describe("csv", () => {
  it("escapes cells and guards formulas", () => {
    expect(toCsv(["a", "b"], [["x,y", '=SUM(A1)'], [null, 1.23456]])).toBe('a,b\r\n"x,y",\'=SUM(A1)\r\n,1.235\r\n');
  });

  it("food CSV computes nutrients from the snapshot", async () => {
    await getDb().foodEntries.put(FIXTURES.foodEntries);
    const csv = await csvFood();
    const [, line] = csv.trim().split("\r\n");
    expect(line).toContain("Egg");
    expect(line).toContain(",216,"); // 3 x 72 kcal
  });
});
