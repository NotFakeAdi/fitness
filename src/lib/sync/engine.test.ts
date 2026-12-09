import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../db";
import { repo } from "../repo";
import type { BodyweightEntry } from "../types";
import { backoffDelay, decide, pullAll, pushOutbox, resolveConflict, runSyncCycle } from "./engine";
import { toRow, type BaseRow, type BodyweightRow } from "./mappers";
import { META, listConflicts } from "./meta";
import { FakeRemote, FIXTURES, freshDb } from "./test-utils";

const DEVICE = "device-a";
const OTHER = "device-b";

function bw(over: Partial<BodyweightEntry> = {}): BodyweightEntry {
  return { ...FIXTURES.bodyweights, ...over };
}

/** A row as another device would have written it. */
function remoteRow(rec: BodyweightEntry, device = OTHER): BaseRow {
  return { ...toRow("bodyweights", rec), device_id: device };
}

beforeEach(() => {
  freshDb();
});

describe("push", () => {
  it("drains the outbox and is idempotent (same op pushed twice -> one row)", async () => {
    const remote = new FakeRemote();
    const rec = await repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg: 82.4, note: "" });
    const op = (await getDb().outbox.toArray())[0];

    const r1 = await pushOutbox(remote, { deviceId: DEVICE });
    expect(r1.pushed).toBe(1);
    expect(await getDb().outbox.count()).toBe(0);

    // Re-queue the very same op (e.g. the response was lost and we retry).
    await getDb().outbox.add(op);
    const r2 = await pushOutbox(remote, { deviceId: DEVICE });
    expect(r2.pushed).toBe(1);

    const rows = remote.rows("bodyweights");
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(rec.id);
    expect(rows[0].device_id).toBe(DEVICE);
  });

  it("pushes parents before children regardless of queue order", async () => {
    const remote = new FakeRemote();
    const order: string[] = [];
    const orig = remote.upsert.bind(remote);
    remote.upsert = async (t, rows) => {
      order.push(t);
      return orig(t, rows);
    };
    await getDb().sets.put(FIXTURES.sets);
    await getDb().sessions.put(FIXTURES.sessions);
    await getDb().outbox.bulkAdd([
      { opId: "o1", table: "sets", recordId: FIXTURES.sets.id, op: "upsert", rev: 3, queuedAt: "2026-01-01T00:00:00.000Z", attempts: 0, lastError: null },
      { opId: "o2", table: "sessions", recordId: FIXTURES.sessions.id, op: "upsert", rev: 3, queuedAt: "2026-01-02T00:00:00.000Z", attempts: 0, lastError: null },
    ]);
    await pushOutbox(remote, { deviceId: DEVICE });
    expect(order).toEqual(["sessions", "sets"]);
  });

  it("keeps the op and increments attempts on failure", async () => {
    const remote = new FakeRemote();
    await repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg: 82.4, note: "" });
    remote.failUpserts = 1;
    const r = await pushOutbox(remote, { deviceId: DEVICE });
    expect(r.failed).toBe(1);
    expect(r.lastError).toMatch(/boom/);
    const [op] = await getDb().outbox.toArray();
    expect(op.attempts).toBe(1);
    expect(op.lastError).toMatch(/boom/);
    expect(remote.rows("bodyweights")).toHaveLength(0);

    // Network failure: also kept, flagged offline.
    remote.failUpserts = 1;
    remote.failWith = "network";
    const r2 = await pushOutbox(remote, { deviceId: DEVICE });
    expect(r2.offline).toBe(true);
    expect((await getDb().outbox.toArray())[0].attempts).toBe(2);

    // Then it succeeds and the op is removed.
    const r3 = await pushOutbox(remote, { deviceId: DEVICE });
    expect(r3.pushed).toBe(1);
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("does not drop a newer op queued while the request was in flight", async () => {
    const remote = new FakeRemote();
    const rec = await repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg: 82.4, note: "" });
    const orig = remote.upsert.bind(remote);
    remote.upsert = async (t, rows) => {
      await orig(t, rows);
      await repo.update("bodyweights", rec.id, { weightKg: 82.0 }); // edit lands mid-request
    };
    await pushOutbox(remote, { deviceId: DEVICE });
    const ops = await getDb().outbox.toArray();
    expect(ops).toHaveLength(1);
    expect(ops[0].rev).toBe(2);
  });

  it("never uploads photos", async () => {
    const remote = new FakeRemote();
    await getDb().outbox.add({ opId: "p", table: "photos", recordId: "x", op: "upsert", rev: 1, queuedAt: "2026-01-01T00:00:00.000Z", attempts: 0, lastError: null });
    await pushOutbox(remote, { deviceId: DEVICE });
    expect(remote.upsertCalls).toBe(0);
    expect(await getDb().outbox.count()).toBe(0);
  });
});

describe("pull", () => {
  it("applies remote rows without creating outbox ops and stores a cursor", async () => {
    const remote = new FakeRemote();
    remote.serverWrite("bodyweights", remoteRow(bw()));
    remote.serverWrite("sets", { ...toRow("sets", FIXTURES.sets), device_id: OTHER });
    const r = await pullAll(remote, { deviceId: DEVICE });
    expect(r.applied).toBe(2);
    expect(await getDb().bodyweights.get(FIXTURES.bodyweights.id)).toEqual(FIXTURES.bodyweights);
    expect(await getDb().sets.get(FIXTURES.sets.id)).toEqual(FIXTURES.sets);
    expect(await getDb().outbox.count()).toBe(0);
    expect((await getDb().meta.get(META.cursor("bodyweights")))?.value).toBeTruthy();
  });

  it("last writer wins when there is no local pending change", async () => {
    const remote = new FakeRemote();
    await getDb().bodyweights.put(bw({ weightKg: 80, updatedAt: "2026-01-05T09:00:00.000Z", rev: 2 }));
    // newer remote -> applied
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 81, updatedAt: "2026-01-06T09:00:00.000Z", rev: 3 })));
    await pullAll(remote, { deviceId: DEVICE });
    expect((await getDb().bodyweights.get(FIXTURES.bodyweights.id))?.weightKg).toBe(81);

    // older remote -> ignored
    await getDb().bodyweights.put(bw({ weightKg: 85, updatedAt: "2026-01-09T09:00:00.000Z", rev: 4 }));
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 79, updatedAt: "2026-01-07T09:00:00.000Z", rev: 9 })));
    await pullAll(remote, { deviceId: DEVICE });
    expect((await getDb().bodyweights.get(FIXTURES.bodyweights.id))?.weightKg).toBe(85);

    // same updatedAt -> higher rev wins
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 86, updatedAt: "2026-01-09T09:00:00.000Z", rev: 5 })));
    await pullAll(remote, { deviceId: DEVICE });
    expect((await getDb().bodyweights.get(FIXTURES.bodyweights.id))?.weightKg).toBe(86);
    expect(await listConflicts()).toHaveLength(0);
  });

  it("detects a conflict when a local unsynced change exists, and does not overwrite", async () => {
    const remote = new FakeRemote();
    // Shared starting point, synced.
    await getDb().bodyweights.put(bw({ rev: 1, updatedAt: FIXTURES.bodyweights.createdAt }));
    // Local edit (pending op).
    const local = await repo.update("bodyweights", FIXTURES.bodyweights.id, { weightKg: 83 });
    // Another device edited too.
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 84, rev: 2, updatedAt: "2026-01-06T10:00:00.000Z" })));

    const r = await runSyncCycle(remote, { deviceId: DEVICE });
    expect(r.pull.conflicts).toBe(1);
    expect(r.push.blocked).toBe(1);
    expect((await getDb().bodyweights.get(FIXTURES.bodyweights.id))?.weightKg).toBe(83);
    // The cloud copy was not overwritten while the conflict is open.
    expect((remote.rows("bodyweights")[0] as BodyweightRow).weight_kg).toBe(84);

    const [c] = await listConflicts();
    expect(c.table).toBe("bodyweights");
    expect((c.local as BodyweightEntry).weightKg).toBe(83);
    expect((c.remote as BodyweightEntry).weightKg).toBe(84);
    expect(local?.rev).toBe(2);
  });

  it("resolving with 'Keep this device' re-queues local with rev = max + 1", async () => {
    const remote = new FakeRemote();
    await getDb().bodyweights.put(bw({ rev: 1, updatedAt: FIXTURES.bodyweights.createdAt }));
    await repo.update("bodyweights", FIXTURES.bodyweights.id, { weightKg: 83 });
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 84, rev: 7, updatedAt: "2026-01-06T10:00:00.000Z" })));
    await runSyncCycle(remote, { deviceId: DEVICE });

    await resolveConflict("bodyweights", FIXTURES.bodyweights.id, "local");
    expect(await listConflicts()).toHaveLength(0);
    const rec = await getDb().bodyweights.get(FIXTURES.bodyweights.id);
    expect(rec?.rev).toBe(8);
    expect(rec?.weightKg).toBe(83);

    // Next cycle: the old cloud row is re-read but not re-flagged; local wins on the server.
    const r = await runSyncCycle(remote, { deviceId: DEVICE });
    expect(r.pull.conflicts).toBe(0);
    expect(r.push.pushed).toBe(1);
    expect((remote.rows("bodyweights")[0] as BodyweightRow).weight_kg).toBe(83);
    expect(remote.rows("bodyweights")[0].rev).toBe(8);
  });

  it("resolving with 'Use cloud version' applies remote and drops the local change", async () => {
    const remote = new FakeRemote();
    await getDb().bodyweights.put(bw({ rev: 1, updatedAt: FIXTURES.bodyweights.createdAt }));
    await repo.update("bodyweights", FIXTURES.bodyweights.id, { weightKg: 83 });
    remote.serverWrite("bodyweights", remoteRow(bw({ weightKg: 84, rev: 2, updatedAt: "2026-01-06T10:00:00.000Z" })));
    await runSyncCycle(remote, { deviceId: DEVICE });

    await resolveConflict("bodyweights", FIXTURES.bodyweights.id, "remote");
    expect((await getDb().bodyweights.get(FIXTURES.bodyweights.id))?.weightKg).toBe(84);
    expect(await getDb().outbox.count()).toBe(0);
    expect(await listConflicts()).toHaveLength(0);
  });

  it("ignores its own echoes and takes the cloud copy over untouched seeds", async () => {
    const remote = new FakeRemote();
    const seeded = await repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg: 70, note: "" });
    // Another device already has an edited version of the same id.
    remote.serverWrite("bodyweights", remoteRow({ ...seeded, weightKg: 71, rev: 4, updatedAt: "2026-01-09T00:00:00.000Z" }));
    const r = await runSyncCycle(remote, { deviceId: DEVICE });
    expect(r.pull.conflicts).toBe(0);
    expect((await getDb().bodyweights.get(seeded.id))?.weightKg).toBe(71);
    expect(await getDb().outbox.count()).toBe(0);

    // Our own write comes back on the next pull and is ignored even with a newer local edit pending.
    await repo.update("bodyweights", seeded.id, { weightKg: 72 });
    await pushOutbox(remote, { deviceId: DEVICE });
    await repo.update("bodyweights", seeded.id, { weightKg: 73 });
    const r2 = await pullAll(remote, { deviceId: DEVICE });
    expect(r2.conflicts).toBe(0);
    expect((await getDb().bodyweights.get(seeded.id))?.weightKg).toBe(73);
  });

  it("decide(): identical content with a pending op just drops the op", () => {
    const rec = bw();
    expect(decide({ table: "bodyweights", local: rec, remote: { ...rec, rev: 9 }, remoteDeviceId: OTHER, deviceId: DEVICE, hasPendingOp: true })).toBe("apply-drop-op");
    expect(decide({ table: "bodyweights", local: undefined, remote: rec, remoteDeviceId: OTHER, deviceId: DEVICE, hasPendingOp: false })).toBe("apply");
  });
});

describe("backoff", () => {
  it("grows exponentially, is capped and jittered", () => {
    expect(backoffDelay(1, () => 1)).toBe(2000);
    expect(backoffDelay(3, () => 1)).toBe(8000);
    expect(backoffDelay(3, () => 0)).toBe(4000);
    expect(backoffDelay(50, () => 1)).toBe(300_000);
  });
});
