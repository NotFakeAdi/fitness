/**
 * First sync of an account on this device. Pure data movement (no timers, no
 * React), so it runs against the FakeRemote in tests.
 *
 * Guarantees:
 *  - Signing in never wipes or overwrites this device's unsynced records with
 *    an empty (or emptier) cloud account.
 *  - When both sides hold user data, nothing moves until the user picks a
 *    FirstSyncChoice (the runtime pauses sync in state "needs-decision").
 *  - Pending changes that belong to a different account are never touched or
 *    uploaded here (see account.ts for the ownership rule).
 *
 * Flow (runtime.ts drives it):
 *   firstSyncPreflight()  -> counts this device's own data and the cloud's,
 *                            ignoring untouched reference seeds.
 *     only device has data -> runFirstSync("merge"): everything is pushed.
 *     only cloud has data  -> runFirstSync("merge"): everything is pulled.
 *     both                 -> ask: merge / keep-local / keep-cloud.
 *   runFirstSync(choice)  -> full pull with the choice's overlap rules, then
 *                            "local" ops are adopted by the account and pushed.
 */
import { getDb } from "../db";
import { PROGRAM_ID } from "../seed/program";
import type { Exercise, OutboxOp, SyncedRecord } from "../types";
import { LOCAL_OWNER, adoptLocalOps, ownerOf } from "./account";
import { PULL_PAGE, isPristine, pullAll, pushOutbox, type PullResult, type PushResult } from "./engine";
import { fromRow, sameContent, type BaseRow } from "./mappers";
import { META, type SyncConflict } from "./meta";
import { isNewer, localTable, queueOp, versionKey } from "./outbox";
import type { SyncRemote } from "./remote";
import { REMOTE_TABLE, SYNC_TABLES, isSyncTable, type SyncTable } from "./tables";

export type FirstSyncChoice = "merge" | "keep-local" | "keep-cloud";

/** What was decided for an account on this device (stored in meta). */
export interface FirstSyncDecision {
  choice: FirstSyncChoice | "auto" | "legacy";
  removeLocalOnly?: boolean;
  at: string;
  localTotal?: number;
  remoteTotal?: number;
}

/** A choice the user made, persisted until it has been applied. */
export interface FirstSyncPending {
  choice: FirstSyncChoice;
  removeLocalOnly: boolean;
}

export type TableCounts = Partial<Record<SyncTable, number>>;

export interface FirstSyncPreflight {
  userId: string;
  /** This device's own data per table (records with a pending change this account may take). */
  local: TableCounts;
  /** Cloud data per table. */
  remote: TableCounts;
  localTotal: number;
  remoteTotal: number;
  /** Records present on both sides with different content. */
  overlap: number;
  /** The account this device last synced with, when it is a different one. */
  previousUserId: string | null;
  /** Display label of that account (filled in by the runtime). */
  previousAccount?: string | null;
  /**
   * Sync waits for the user's choice when:
   *  - "both": this device and the cloud both hold user data, or
   *  - "other-account": this device holds signed-out changes made after a
   *    different account was last synced here (they are never moved into this
   *    account without asking).
   */
  needsDecision: boolean;
  reason: "both" | "other-account" | null;
  checkedAt: string;
}

/**
 * Untouched reference data created by first-run seeding: default settings, the
 * built-in programme and built-in exercises, still at rev 1 and never edited.
 * Not "user data": it never triggers the question and always yields to the
 * cloud's copy.
 */
export function isReferenceSeed(table: SyncTable, rec: SyncedRecord): boolean {
  if (!isPristine(rec)) return false;
  if (table === "settings") return true;
  if (table === "programs") return rec.id === PROGRAM_ID;
  if (table === "exercises") return !(rec as Exercise).isCustom;
  return false;
}

/** Ops that may move into `userId`'s account: its own and signed-out ("local") ones. */
export function isAdoptable(op: Pick<OutboxOp, "owner">, userId: string): boolean {
  const o = ownerOf(op, userId);
  return o === userId || o === LOCAL_OWNER;
}

/**
 * This device's candidate data for the account: every record with a pending
 * change it may take. Records that are already in some cloud (no pending op,
 * e.g. pulled from a previous account) are not this device's data to upload.
 */
async function localCandidates(userId: string): Promise<Map<SyncTable, Map<string, SyncedRecord>>> {
  const db = getDb();
  const ops = (await db.outbox.toArray()).filter((o) => isSyncTable(o.table) && isAdoptable(o, userId));
  const out = new Map<SyncTable, Map<string, SyncedRecord>>();
  for (const table of SYNC_TABLES) {
    const ids = [...new Set(ops.filter((o) => o.table === table).map((o) => o.recordId))];
    if (ids.length === 0) continue;
    const recs = await localTable(table).bulkGet(ids);
    const m = new Map<string, SyncedRecord>();
    for (const r of recs) if (r) m.set(r.id, r);
    out.set(table, m);
  }
  return out;
}

const counts = (r: SyncedRecord, table: SyncTable) => !r.deletedAt && !isReferenceSeed(table, r);

async function forEachRemotePage(
  remote: SyncRemote, table: SyncTable, pageSize: number, fn: (rows: BaseRow[]) => void | Promise<void>,
): Promise<void> {
  let since: string | null = null;
  for (let guard = 0; guard < 10_000; guard++) {
    const rows = await remote.pullSince(REMOTE_TABLE[table], since, pageSize);
    if (rows.length === 0) break;
    await fn(rows);
    const last = rows[rows.length - 1].server_updated_at;
    if (rows.length < pageSize || !last) break;
    since = last;
  }
}

/** Read-only look at both sides before the first sync. Writes nothing. */
export async function firstSyncPreflight(
  remote: SyncRemote, opts: { userId: string; previousUserId?: string | null; pageSize?: number },
): Promise<FirstSyncPreflight> {
  const pageSize = opts.pageSize ?? PULL_PAGE;
  const cand = await localCandidates(opts.userId);
  const local: TableCounts = {};
  const remoteCounts: TableCounts = {};
  let localTotal = 0;
  let remoteTotal = 0;
  let overlap = 0;
  for (const table of SYNC_TABLES) {
    const mine = cand.get(table);
    for (const r of mine?.values() ?? []) {
      if (!counts(r, table)) continue;
      local[table] = (local[table] ?? 0) + 1;
      localTotal++;
    }
    const seen = new Set<string>();
    await forEachRemotePage(remote, table, pageSize, (rows) => {
      for (const row of rows) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        const rec = fromRow(table, row);
        if (counts(rec, table)) {
          remoteCounts[table] = (remoteCounts[table] ?? 0) + 1;
          remoteTotal++;
        }
        const l = mine?.get(rec.id);
        if (l && !isReferenceSeed(table, l) && !sameContent(table, l, rec)) overlap++;
      }
    });
  }
  const previousUserId = opts.previousUserId && opts.previousUserId !== opts.userId ? opts.previousUserId : null;
  const reason = localTotal === 0 ? null : remoteTotal > 0 ? "both" : previousUserId ? "other-account" : null;
  return {
    userId: opts.userId,
    local,
    remote: remoteCounts,
    localTotal,
    remoteTotal,
    overlap,
    previousUserId,
    needsDecision: reason !== null,
    reason,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Who wins when a record exists on both sides with different content and this
 * device has an unsynced change to it.
 *  - Untouched reference seeds always yield to the cloud.
 *  - keep-cloud: cloud. keep-local: this device.
 *  - merge: an edited copy beats an untouched first version (rev 1); two
 *    edited copies are a conflict for the user; two untouched copies: newest
 *    wins (later updatedAt, then higher rev).
 */
export function firstSyncDecide(
  choice: FirstSyncChoice, table: SyncTable, local: SyncedRecord, remote: SyncedRecord,
): "local" | "remote" | "conflict" {
  if (isReferenceSeed(table, local)) return "remote";
  if (choice === "keep-cloud") return "remote";
  if (choice === "keep-local") return "local";
  const lp = isPristine(local);
  const rp = isPristine(remote);
  if (lp && !rp) return "remote";
  if (rp && !lp) return "local";
  if (!lp && !rp) return "conflict";
  return isNewer(remote, local) ? "remote" : "local";
}

export interface FirstSyncApplyResult extends PullResult {
  /** Overlapping records where this device's version was kept. */
  keptLocal: number;
}

async function applyFirstSyncRows(
  table: SyncTable,
  rows: BaseRow[],
  ctx: { userId: string; choice: FirstSyncChoice; seen: Map<SyncTable, Set<string>>; totals: { keptLocal: number } },
): Promise<PullResult> {
  const db = getDb();
  const t = localTable(table);
  const res: PullResult = { applied: 0, ignored: 0, conflicts: 0 };
  let seen = ctx.seen.get(table);
  if (!seen) ctx.seen.set(table, (seen = new Set()));
  await db.transaction("rw", [t, db.outbox, db.meta], async () => {
    for (const row of rows) {
      const remote = fromRow(table, row);
      seen.add(remote.id);
      const local = await t.get(remote.id);
      const ops = await db.outbox.where("recordId").equals(remote.id).filter((o) => o.table === table).toArray();
      const mine = ops.filter((o) => isAdoptable(o, ctx.userId));
      const foreign = ops.filter((o) => !isAdoptable(o, ctx.userId));
      const takeRemote = async () => {
        await t.put(remote);
        if (mine.length) await db.outbox.bulkDelete(mine.map((o) => o.opId));
        await db.meta.delete(META.conflict(table, remote.id));
        await db.meta.delete(META.resolved(table, remote.id));
        res.applied++;
      };

      if (!local) {
        await takeRemote();
        continue;
      }
      // Another account's unsynced change: leave it for that account.
      if (foreign.length > 0) {
        res.ignored++;
        continue;
      }
      // Same data, or nothing unsynced here (the local copy already lives in a
      // cloud): the account's copy is taken, nothing is lost.
      if (sameContent(table, local, remote) || mine.length === 0) {
        await takeRemote();
        continue;
      }

      const d = firstSyncDecide(ctx.choice, table, local, remote);
      if (d === "remote") {
        await takeRemote();
      } else if (d === "local") {
        // This device wins. Make sure every other device accepts it as newer.
        if (!isNewer(local, remote)) {
          const rec: SyncedRecord = { ...local, rev: Math.max(local.rev, remote.rev) + 1, updatedAt: new Date().toISOString() };
          await t.put(rec);
          await queueOp(table, rec, ctx.userId);
        }
        await db.meta.put({ key: META.resolved(table, remote.id), value: versionKey(remote) });
        ctx.totals.keptLocal++;
        res.ignored++;
      } else {
        const key = META.conflict(table, remote.id);
        const prev = (await db.meta.get(key))?.value as SyncConflict | undefined;
        const c: SyncConflict = { table, id: remote.id, local, remote, detectedAt: prev?.detectedAt ?? new Date().toISOString() };
        await db.meta.put({ key, value: c });
        res.conflicts++;
      }
    }
  });
  return res;
}

/** keep-cloud + "also remove": drop this device's records the cloud does not have. */
async function removeLocalOnlyRecords(userId: string, seen: Map<SyncTable, Set<string>>): Promise<number> {
  const db = getDb();
  const cand = await localCandidates(userId);
  let removed = 0;
  for (const [table, recs] of cand) {
    const t = localTable(table);
    const drop = [...recs.values()].filter((r) => !seen.get(table)?.has(r.id) && !isReferenceSeed(table, r)).map((r) => r.id);
    if (drop.length === 0) continue;
    await db.transaction("rw", [t, db.outbox], async () => {
      await t.bulkDelete(drop);
      const ids = new Set(drop);
      await db.outbox.filter((o) => o.table === table && ids.has(o.recordId)).delete();
    });
    removed += drop.length;
  }
  return removed;
}

export interface FirstSyncResult {
  pull: FirstSyncApplyResult;
  removed: number;
  /** Signed-out ("local") changes moved into the account. */
  adopted: number;
  /** Signed-out changes left queued for the previous account (keep-cloud only). */
  returned: number;
  push: PushResult;
}

/**
 * Run the first sync for `userId` with a choice. Safe to re-run with the same
 * choice after a failure (a full pull is idempotent; a re-stamped local winner
 * is already newer the second time).
 *
 * Signed-out ("local") changes that survive the pull:
 *  - merge / keep-local: move into this account and upload.
 *  - keep-cloud: with "removeLocalOnly" they are deleted from this device;
 *    otherwise, when the device last synced with a different account
 *    (previousUserId), they stay queued for that account; on a device that
 *    never synced, they move into this account (there is no one else's).
 */
export async function runFirstSync(
  remote: SyncRemote,
  opts: {
    deviceId: string; userId: string; choice: FirstSyncChoice; removeLocalOnly?: boolean;
    previousUserId?: string | null; pageSize?: number;
  },
): Promise<FirstSyncResult> {
  const db = getDb();
  await db.meta.where("key").startsWith(META.cursorPrefix).delete();
  const seen = new Map<SyncTable, Set<string>>();
  const totals = { keptLocal: 0 };
  const pulled = await pullAll(remote, {
    deviceId: opts.deviceId,
    pageSize: opts.pageSize,
    fromScratch: true,
    apply: (table, rows) => applyFirstSyncRows(table, rows, { userId: opts.userId, choice: opts.choice, seen, totals }),
  });
  const removed = opts.choice === "keep-cloud" && opts.removeLocalOnly ? await removeLocalOnlyRecords(opts.userId, seen) : 0;
  const previous = opts.previousUserId && opts.previousUserId !== opts.userId ? opts.previousUserId : null;
  let adopted = 0;
  let returned = 0;
  if (opts.choice === "keep-cloud" && previous) {
    returned = await db.outbox.filter((o) => o.owner === LOCAL_OWNER).modify((o) => {
      o.owner = previous;
    });
  } else {
    adopted = await adoptLocalOps(opts.userId);
  }
  const push = await pushOutbox(remote, { deviceId: opts.deviceId, owner: opts.userId });
  return { pull: { ...pulled, keptLocal: totals.keptLocal }, removed, adopted, returned, push };
}
