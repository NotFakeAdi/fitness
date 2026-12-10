import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../db";
import { repo } from "../repo";
import type { BodyweightEntry, ProgressPhoto, SyncedRecord } from "../types";
import { LOCAL_OWNER, adoptLocalOps, heldSummary, setOwner, wipeLocalAccountData } from "./account";
import { backoffDelay, decide, pullAll, pushOutbox, resolveConflict, runSyncCycle } from "./engine";
import { firstSyncDecide, firstSyncPreflight, runFirstSync, type FirstSyncChoice } from "./first-sync";
import { fromRow, toRow, type BaseRow, type BodyweightRow } from "./mappers";
import { META, getDeviceId, listConflicts } from "./meta";
import { localTable, queueOp } from "./outbox";
import { REMOTE_TABLE, SYNC_TABLES, type SyncRecordMap, type SyncTable } from "./tables";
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

describe("a server without a newer table (migration not run)", () => {
  it("pull skips the missing table and still syncs every other table", async () => {
    const remote = new FakeRemote();
    remote.missingTables.add(REMOTE_TABLE.healthDaily);
    remote.serverWrite("bodyweights", remoteRow(bw()));
    remote.serverWrite("checkins", { ...toRow("checkins", FIXTURES.checkins), device_id: OTHER });
    const r = await pullAll(remote, { deviceId: DEVICE });
    expect(r.applied).toBe(2);
    expect(r.missingTables).toEqual(["healthDaily"]);
    expect(await getDb().checkins.get(FIXTURES.checkins.id)).toEqual(FIXTURES.checkins);
    expect(await getDb().meta.get(META.cursor("healthDaily"))).toBeUndefined();
  });

  it("push keeps that table's changes queued without failing, and sends them once the table exists", async () => {
    const remote = new FakeRemote();
    remote.missingTables.add(REMOTE_TABLE.healthDaily);
    await repo.create("healthDaily", { ...FIXTURES.healthDaily, id: undefined });
    await repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg: 82.4, note: "" });
    const cycle = await runSyncCycle(remote, { deviceId: DEVICE });
    expect(cycle.push).toMatchObject({ pushed: 1, failed: 0, unavailable: 1, lastError: null });
    const left = await getDb().outbox.toArray();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ table: "healthDaily", attempts: 0, lastError: null });

    remote.missingTables.clear();
    const again = await pushOutbox(remote, { deviceId: DEVICE });
    expect(again.pushed).toBe(1);
    expect(remote.rows("health_daily")).toHaveLength(1);
  });

  it("first sync preflight reads a missing table as empty", async () => {
    const remote = new FakeRemote();
    remote.missingTables.add(REMOTE_TABLE.healthDaily);
    remote.serverWrite("bodyweights", remoteRow(bw()));
    const pf = await firstSyncPreflight(remote, { userId: "user-a" });
    expect(pf.remote).toMatchObject({ bodyweights: 1 });
  });
});

describe("backoff", () => {
  it("grows exponentially, is capped and jittered", () => {
    expect(backoffDelay(1, () => 1)).toBe(2000);
    expect(backoffDelay(3, () => 1)).toBe(8000);
    expect(backoffDelay(3, () => 0)).toBe(4000);
    expect(backoffDelay(50, () => 1)).toBe(900_000);
  });
});

// ---------------------------------------------------------------- first sync & accounts

const USER_A = "user-a";
const USER_B = "user-b";

type Rec<T extends SyncTable> = SyncRecordMap[T];

/** A record on this device with an unsynced change queued (what repo writes leave behind). */
async function localWrite<T extends SyncTable>(table: T, rec: Rec<T>) {
  await localTable(table).put(rec);
  await queueOp(table, rec);
}

/** A row already in the cloud account (written by another device). */
function cloudWrite<T extends SyncTable>(remote: FakeRemote, table: T, rec: Rec<T>) {
  remote.serverWrite(REMOTE_TABLE[table], { ...toRow(table, rec), device_id: OTHER });
}

function cloudGet<T extends SyncTable>(remote: FakeRemote, table: T, id: string): Rec<T> | undefined {
  const row = remote.rows(REMOTE_TABLE[table]).find((r) => r.id === id);
  return row ? (fromRow(table, row) as Rec<T>) : undefined;
}

async function localGet<T extends SyncTable>(table: T, id: string): Promise<Rec<T> | undefined> {
  return (await localTable(table).get(id)) as Rec<T> | undefined;
}

const pristine = (iso: string) => ({ rev: 1, createdAt: iso, updatedAt: iso });

/** Reference data exactly as first-run seeding leaves it: rev 1, never edited, queued. */
async function seedReference() {
  await localWrite("settings", { ...FIXTURES.settings, ...pristine("2026-02-10T00:00:00.000Z") });
  await localWrite("exercises", { ...FIXTURES.exercises, ...pristine("2026-02-10T00:00:00.000Z") });
}

async function snapshotLocal(): Promise<Record<string, SyncedRecord[]>> {
  const out: Record<string, SyncedRecord[]> = {};
  for (const t of SYNC_TABLES) out[t] = await localTable(t).toArray();
  return out;
}

/** The app signs in: changes made so far become signed-out ("local") changes. */
const signIn = (userId: string) => setOwner(userId);

describe("first sync: populated device + empty cloud", () => {
  it("loses nothing locally and pushes everything, without asking", async () => {
    const remote = new FakeRemote();
    await seedReference();
    const personal = ["sessions", "sessionExercises", "sets", "foodEntries", "bodyweights"] as const;
    for (const t of personal) await localWrite(t, FIXTURES[t] as never);
    await signIn(USER_A);
    const before = await snapshotLocal();

    const pf = await firstSyncPreflight(remote, { userId: USER_A });
    expect(pf).toMatchObject({ localTotal: personal.length, remoteTotal: 0, needsDecision: false, reason: null });
    expect(await getDb().outbox.count()).toBe(personal.length + 2); // the preflight writes nothing

    const r = await runFirstSync(remote, { deviceId: DEVICE, userId: USER_A, choice: "merge" });
    expect(r.push.failed).toBe(0);
    expect(r.push.pushed).toBe(personal.length + 2); // + the seeded settings and exercise
    expect(await snapshotLocal()).toEqual(before); // nothing lost or changed on the device
    for (const t of personal) expect(cloudGet(remote, t, FIXTURES[t].id)).toEqual(FIXTURES[t]);
    expect(await getDb().outbox.count()).toBe(0);
  });
});

describe("first sync: empty device + populated cloud", () => {
  it("pulls everything and pushes nothing back", async () => {
    const remote = new FakeRemote();
    const tables = ["settings", "exercises", "sessions", "sets", "foodEntries", "bodyweights"] as const;
    for (const t of tables) cloudWrite(remote, t, FIXTURES[t] as never);
    await seedReference(); // a fresh device still has its untouched seeds
    await signIn(USER_A);

    const pf = await firstSyncPreflight(remote, { userId: USER_A });
    expect(pf).toMatchObject({ localTotal: 0, remoteTotal: tables.length, needsDecision: false });

    const r = await runFirstSync(remote, { deviceId: DEVICE, userId: USER_A, choice: "merge" });
    for (const t of tables) expect(await localGet(t, FIXTURES[t].id)).toEqual(FIXTURES[t]);
    expect(r.pull.applied).toBe(tables.length);
    expect(r.push.pushed).toBe(0);
    expect(remote.upsertCalls).toBe(0);
    expect(await getDb().outbox.count()).toBe(0);
    expect(await listConflicts()).toHaveLength(0);
  });
});

describe("first sync: populated device + populated cloud, overlapping ids", () => {
  const BOTH = "bw-both-edited";
  const CLOUD_ONLY = "bw-cloud-only";
  const CHECKIN = "ci-local-edited";
  const MEAS = "m-local-untouched";
  const CARDIO = "c-both-untouched";

  async function setup() {
    const remote = new FakeRemote();
    await seedReference();
    // Edited on both sides -> merge sends it to conflicts.
    await localWrite("bodyweights", bw({ id: BOTH, weightKg: 83, rev: 2, updatedAt: "2026-01-06T10:00:00.000Z" }));
    cloudWrite(remote, "bodyweights", bw({ id: BOTH, weightKg: 84, rev: 3, updatedAt: "2026-01-07T10:00:00.000Z" }));
    // Edited here, untouched (but newer) in the cloud -> merge keeps the edit.
    await localWrite("checkins", { ...FIXTURES.checkins, id: CHECKIN, sleepHours: 6, rev: 2, createdAt: "2026-01-03T07:00:00.000Z", updatedAt: "2026-01-04T07:00:00.000Z" });
    cloudWrite(remote, "checkins", { ...FIXTURES.checkins, id: CHECKIN, sleepHours: 8, ...pristine("2026-01-08T07:00:00.000Z") });
    // Untouched here, edited in the cloud -> merge takes the cloud edit.
    await localWrite("measurements", { ...FIXTURES.measurements, id: MEAS, valueCm: 84, ...pristine("2026-01-05T06:35:00.000Z") });
    cloudWrite(remote, "measurements", { ...FIXTURES.measurements, id: MEAS, valueCm: 83, rev: 2, createdAt: "2026-01-05T06:35:00.000Z", updatedAt: "2026-01-06T06:35:00.000Z" });
    // Untouched on both sides -> merge: newest wins (this device).
    await localWrite("cardio", { ...FIXTURES.cardio, id: CARDIO, durationMin: 30, ...pristine("2026-01-10T00:00:00.000Z") });
    cloudWrite(remote, "cardio", { ...FIXTURES.cardio, id: CARDIO, durationMin: 20, ...pristine("2026-01-09T00:00:00.000Z") });
    // Only on this device / only in the cloud.
    await localWrite("foodEntries", FIXTURES.foodEntries);
    cloudWrite(remote, "bodyweights", bw({ id: CLOUD_ONLY, weightKg: 80 }));
    // Edited settings in the cloud vs untouched seeded settings here.
    cloudWrite(remote, "settings", FIXTURES.settings);
    await signIn(USER_A);
    return remote;
  }

  async function run(choice: FirstSyncChoice, removeLocalOnly = false) {
    const remote = await setup();
    const pf = await firstSyncPreflight(remote, { userId: USER_A });
    expect(pf).toMatchObject({ localTotal: 5, remoteTotal: 6, overlap: 4, needsDecision: true, reason: "both" });
    expect(pf.local).toMatchObject({ bodyweights: 1, checkins: 1, measurements: 1, cardio: 1, foodEntries: 1 });
    expect(pf.local.settings).toBeUndefined(); // untouched seeds are not "data"
    const r = await runFirstSync(remote, { deviceId: DEVICE, userId: USER_A, choice, removeLocalOnly });
    return { remote, r };
  }

  /** Every choice: cloud-only rows arrive, edited cloud settings beat the untouched seed. */
  async function common(remote: FakeRemote) {
    expect((await localGet("bodyweights", CLOUD_ONLY))?.weightKg).toBe(80);
    expect(await localGet("settings", "settings")).toEqual(FIXTURES.settings);
    expect(cloudGet(remote, "settings", "settings")).toEqual(FIXTURES.settings);
  }

  it("merge: newest/edited copy wins per record, edits on both sides become conflicts", async () => {
    const { remote, r } = await run("merge");
    await common(remote);
    expect(r.pull.conflicts).toBe(1);
    const [c] = await listConflicts();
    expect(c).toMatchObject({ table: "bodyweights", id: BOTH });
    expect((c.local as BodyweightEntry).weightKg).toBe(83);
    expect((c.remote as BodyweightEntry).weightKg).toBe(84);
    // Nothing overwritten while the conflict is open; its upload is blocked.
    expect((await localGet("bodyweights", BOTH))?.weightKg).toBe(83);
    expect(cloudGet(remote, "bodyweights", BOTH)?.weightKg).toBe(84);
    expect(r.push.blocked).toBe(1);

    const ci = await localGet("checkins", CHECKIN);
    expect(ci).toMatchObject({ sleepHours: 6, rev: 3 }); // re-stamped so other devices take it
    expect(cloudGet(remote, "checkins", CHECKIN)).toMatchObject({ sleepHours: 6, rev: 3 });
    expect((await localGet("measurements", MEAS))?.valueCm).toBe(83);
    expect((await localGet("cardio", CARDIO))?.durationMin).toBe(30);
    expect(cloudGet(remote, "cardio", CARDIO)?.durationMin).toBe(30);
    expect(cloudGet(remote, "foodEntries", FIXTURES.foodEntries.id)).toEqual(FIXTURES.foodEntries);

    // Choosing a side in the conflicts card finishes the job.
    await resolveConflict("bodyweights", BOTH, "local");
    await runSyncCycle(remote, { deviceId: DEVICE, owner: USER_A });
    expect(cloudGet(remote, "bodyweights", BOTH)?.weightKg).toBe(83);
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("keep this device: local wins every overlap, nothing goes to conflicts", async () => {
    const { remote, r } = await run("keep-local");
    await common(remote);
    expect(r.pull.conflicts).toBe(0);
    expect(r.pull.keptLocal).toBe(4);
    expect(await localGet("bodyweights", BOTH)).toMatchObject({ weightKg: 83, rev: 4 });
    expect(cloudGet(remote, "bodyweights", BOTH)).toMatchObject({ weightKg: 83, rev: 4 });
    expect(cloudGet(remote, "checkins", CHECKIN)?.sleepHours).toBe(6);
    expect(cloudGet(remote, "measurements", MEAS)?.valueCm).toBe(84);
    expect(cloudGet(remote, "cardio", CARDIO)?.durationMin).toBe(30);
    expect(cloudGet(remote, "foodEntries", FIXTURES.foodEntries.id)).toEqual(FIXTURES.foodEntries);
    expect(await getDb().outbox.count()).toBe(0);

    // The next regular cycle re-reads the overlap window and stays quiet.
    const next = await runSyncCycle(remote, { deviceId: DEVICE, owner: USER_A });
    expect(next.pull.conflicts).toBe(0);
    expect(await listConflicts()).toHaveLength(0);
    expect((await localGet("bodyweights", BOTH))?.weightKg).toBe(83);
  });

  it("keep cloud: cloud wins every overlap, device-only records are kept and uploaded", async () => {
    const { remote, r } = await run("keep-cloud");
    await common(remote);
    expect(r.pull.conflicts).toBe(0);
    expect((await localGet("bodyweights", BOTH))?.weightKg).toBe(84);
    expect((await localGet("checkins", CHECKIN))?.sleepHours).toBe(8);
    expect((await localGet("measurements", MEAS))?.valueCm).toBe(83);
    expect((await localGet("cardio", CARDIO))?.durationMin).toBe(20);
    // The cloud copies were not touched.
    expect(cloudGet(remote, "bodyweights", BOTH)).toMatchObject({ weightKg: 84, rev: 3 });
    expect(cloudGet(remote, "checkins", CHECKIN)?.sleepHours).toBe(8);
    // Device-only data survives by default.
    expect(await localGet("foodEntries", FIXTURES.foodEntries.id)).toEqual(FIXTURES.foodEntries);
    expect(cloudGet(remote, "foodEntries", FIXTURES.foodEntries.id)).toEqual(FIXTURES.foodEntries);
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("keep cloud + 'also remove device-only records' drops them (never uploaded)", async () => {
    const { remote, r } = await run("keep-cloud", true);
    expect(r.removed).toBe(1);
    expect(await localGet("foodEntries", FIXTURES.foodEntries.id)).toBeUndefined();
    expect(cloudGet(remote, "foodEntries", FIXTURES.foodEntries.id)).toBeUndefined();
    // Reference seeds are never "removed" (the seeded exercise is not in this cloud).
    expect(await localGet("exercises", FIXTURES.exercises.id)).toBeTruthy();
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("firstSyncDecide(): untouched seeds always yield to the cloud", () => {
    const seed = { ...FIXTURES.settings, ...pristine("2026-03-01T00:00:00.000Z") };
    for (const choice of ["merge", "keep-local", "keep-cloud"] as const) {
      expect(firstSyncDecide(choice, "settings", seed, FIXTURES.settings)).toBe("remote");
    }
  });
});

describe("accounts: sign-out and pending changes", () => {
  const newBw = (weightKg: number) => repo.create("bodyweights", { dateKey: "2026-01-05", measuredAt: "2026-01-05T06:30:00.000Z", weightKg, note: "" });

  it("sign-out 'keep data': records stay and pending changes stay queued for that account", async () => {
    await signIn(USER_A);
    await getDb().meta.put({ key: META.userId, value: USER_A });
    const rec = await newBw(81);
    await setOwner(LOCAL_OWNER); // sign out, keep data
    expect(await localGet("bodyweights", rec.id)).toEqual(rec);
    const [op] = await getDb().outbox.toArray();
    expect(op.owner).toBe(USER_A);
    expect(await heldSummary()).toEqual({ held: 1, owners: [USER_A], local: 0 });
  });

  it("sign-out 'remove data': synced tables, outbox and cursors go; device id and photos stay", async () => {
    await seedReference();
    await newBw(81);
    await localWrite("sessions", FIXTURES.sessions);
    const deviceId = await getDeviceId();
    await getDb().meta.bulkPut([
      { key: META.userId, value: USER_A },
      { key: META.owner, value: USER_A },
      { key: META.cursor("bodyweights"), value: "2026-02-01T00:00:00.000Z" },
      { key: META.conflict("bodyweights", "x"), value: {} },
      { key: META.firstSync(USER_A), value: { choice: "auto", at: "2026-02-01T00:00:00.000Z" } },
      { key: META.bootstrapDone, value: "2026-02-01T00:00:00.000Z" },
      { key: META.lastBackupAt, value: "2026-02-01T00:00:00.000Z" },
    ]);
    const photo = { ...FIXTURES.bodyweights, id: "photo-1", pose: "front", blob: new Blob(["x"]), mime: "image/jpeg", note: "" } as unknown as ProgressPhoto;
    await getDb().photos.put(photo);

    await wipeLocalAccountData();
    for (const t of SYNC_TABLES) expect(await localTable(t).count()).toBe(0);
    expect(await getDb().outbox.count()).toBe(0);
    const keys = (await getDb().meta.toCollection().primaryKeys()) as string[];
    expect(keys.sort()).toEqual([META.lastBackupAt, META.deviceId].sort());
    expect(await getDeviceId()).toBe(deviceId);
    expect(await getDb().photos.count()).toBe(1); // photos only when asked

    await wipeLocalAccountData({ includePhotos: true });
    expect(await getDb().photos.count()).toBe(0);
  });

  it("user A's pending changes are never pushed into user B's account", async () => {
    const cloudA = new FakeRemote();
    const cloudB = new FakeRemote();
    // A has synced on this device before; this change has not uploaded yet.
    await signIn(USER_A);
    await getDb().meta.put({ key: META.userId, value: USER_A });
    const aChange = await newBw(81);
    await setOwner(LOCAL_OWNER); // A signs out, keeping data
    const signedOut = await repo.create("checkins", { ...FIXTURES.checkins, id: undefined });
    await signIn(USER_B);

    // Signed-out changes made after a different account need an explicit choice, even with an empty cloud.
    const pf = await firstSyncPreflight(cloudB, { userId: USER_B, previousUserId: USER_A });
    expect(pf).toMatchObject({ localTotal: 1, remoteTotal: 0, needsDecision: true, reason: "other-account", previousUserId: USER_A });
    expect(pf.local).toEqual({ checkins: 1 });

    // The user picks "Merge": only the signed-out change moves into B.
    const r = await runFirstSync(cloudB, { deviceId: DEVICE, userId: USER_B, choice: "merge", previousUserId: USER_A });
    expect(r.adopted).toBe(1);
    expect(cloudB.rows("checkins").map((x) => x.id)).toEqual([signedOut.id]);
    expect(cloudB.rows("bodyweights")).toHaveLength(0);

    // Regular cycles as B keep holding A's change.
    const cyc = await runSyncCycle(cloudB, { deviceId: DEVICE, owner: USER_B });
    expect(cyc.push.held).toBe(1);
    expect(cloudB.rows("bodyweights")).toHaveLength(0);
    const ops = await getDb().outbox.toArray();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ recordId: aChange.id, owner: USER_A });

    // B signs out, A signs back in: A's change finally uploads to A.
    await setOwner(LOCAL_OWNER);
    await signIn(USER_A);
    const p = await pushOutbox(cloudA, { deviceId: DEVICE, owner: USER_A });
    expect(p.pushed).toBe(1);
    expect(cloudA.rows("bodyweights").map((x) => x.id)).toEqual([aChange.id]);
    expect(cloudA.rows("checkins")).toHaveLength(0);
  });

  it("keep cloud leaves signed-out changes queued for the previous account", async () => {
    const cloudB = new FakeRemote();
    cloudWrite(cloudB, "bodyweights", bw({ id: "b-only", weightKg: 90 }));
    await signIn(USER_A);
    await getDb().meta.put({ key: META.userId, value: USER_A });
    await setOwner(LOCAL_OWNER);
    const signedOut = await newBw(70);
    await signIn(USER_B);

    const r = await runFirstSync(cloudB, { deviceId: DEVICE, userId: USER_B, choice: "keep-cloud", previousUserId: USER_A });
    expect(r.returned).toBe(1);
    expect(cloudB.rows("bodyweights").map((x) => x.id)).toEqual(["b-only"]);
    expect(await localGet("bodyweights", signedOut.id)).toEqual(signedOut);
    const [op] = await getDb().outbox.toArray();
    expect(op).toMatchObject({ recordId: signedOut.id, owner: USER_A });
  });

  it("another account's pending change is not overwritten by this account's pull", async () => {
    const cloudB = new FakeRemote();
    await signIn(USER_A);
    await getDb().meta.put({ key: META.userId, value: USER_A });
    const aSettings = { ...FIXTURES.settings, weightUnit: "lb" as const, rev: 5, updatedAt: "2026-01-20T00:00:00.000Z" };
    await localWrite("settings", aSettings);
    await setOwner(LOCAL_OWNER);
    await signIn(USER_B);
    cloudWrite(cloudB, "settings", FIXTURES.settings);

    await runFirstSync(cloudB, { deviceId: DEVICE, userId: USER_B, choice: "merge", previousUserId: USER_A });
    expect(await localGet("settings", "settings")).toEqual(aSettings);
    expect(cloudGet(cloudB, "settings", "settings")).toEqual(FIXTURES.settings);
    // And a later regular pull leaves it alone too.
    cloudWrite(cloudB, "settings", { ...FIXTURES.settings, rev: 9, updatedAt: "2026-02-01T00:00:00.000Z" });
    const cyc = await runSyncCycle(cloudB, { deviceId: DEVICE, owner: USER_B });
    expect(cyc.pull.conflicts).toBe(0);
    expect(cyc.push.held).toBe(1);
    expect(await localGet("settings", "settings")).toEqual(aSettings);
  });

  it("the same account signing in again takes its signed-out changes", async () => {
    const cloudA = new FakeRemote();
    await signIn(USER_A);
    await getDb().meta.put({ key: META.userId, value: USER_A });
    await setOwner(LOCAL_OWNER);
    const rec = await newBw(75);
    await signIn(USER_A);
    expect(await heldSummary()).toEqual({ held: 0, owners: [], local: 1 });
    expect(await adoptLocalOps(USER_A)).toBe(1); // what the runtime does when last user === this user
    const r = await runSyncCycle(cloudA, { deviceId: DEVICE, owner: USER_A });
    expect(r.push.pushed).toBe(1);
    expect(cloudA.rows("bodyweights").map((x) => x.id)).toEqual([rec.id]);
  });
});
