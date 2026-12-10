/**
 * Sync engine: pure data movement between Dexie and a SyncRemote. No timers,
 * no React, no Supabase specifics (see runtime.ts for scheduling and
 * remote.ts for the Supabase adapter), so it is fully testable.
 *
 * A cycle is: pull (detect conflicts first) -> push (drain the outbox).
 */
import { getDb } from "../db";
import type { OutboxOp, SyncedRecord, WorkoutSession } from "../types";
import { fromRow, sameContent, toRow, type BaseRow } from "./mappers";
import { ownerOf } from "./account";
import { META, type SyncConflict } from "./meta";
import { isNewer, localTable, queueOp, versionKey } from "./outbox";
import { errorMessage, isMissingTableError, isNetworkError, type SyncRemote } from "./remote";
import { REMOTE_TABLE, SYNC_TABLES, isSyncTable, tableRank, type SyncTable } from "./tables";

/** Pull re-reads this much before the cursor, so rows committed out of order are not missed. */
export const CURSOR_OVERLAP_MS = 10_000;
export const PUSH_BATCH = 200;
export const PULL_PAGE = 500;

// ---------------------------------------------------------------- decisions

export type PullDecision =
  | "apply" // write the remote version locally
  | "apply-drop-op" // write remote and drop our pending op (it is stale or identical)
  | "ignore" // keep local
  | "conflict"; // keep local, record a conflict for the user

export interface DecideInput {
  table: SyncTable;
  local: SyncedRecord | undefined;
  remote: SyncedRecord;
  remoteDeviceId: string | null | undefined;
  deviceId: string;
  hasPendingOp: boolean;
  /** versionKey of a remote version the user already overruled with "Keep this device". */
  resolvedVersion?: string | null;
}

/** An untouched record created by seeding or never edited (rev 1, never updated). */
export const isPristine = (r: SyncedRecord) => r.rev === 1 && r.createdAt === r.updatedAt;

/**
 * What to do with one incoming remote row. Rules:
 *  - nothing local -> apply
 *  - our own echo (same device id) -> ignore; local only moves forward
 *  - a version the user already overruled -> ignore
 *  - same data -> adopt remote metadata (drop an identical pending op)
 *  - local has an unsynced change:
 *      - local is pristine (untouched seed / stale first version) -> take remote
 *      - otherwise -> conflict, never overwrite
 *  - otherwise last writer wins: later updatedAt, tie-break by rev
 */
export function decide(i: DecideInput): PullDecision {
  if (!i.local) return "apply";
  if (i.remoteDeviceId && i.remoteDeviceId === i.deviceId) return "ignore";
  if (i.resolvedVersion && i.resolvedVersion === versionKey(i.remote)) return "ignore";
  if (sameContent(i.table, i.local, i.remote)) {
    if (i.hasPendingOp) return "apply-drop-op";
    return isNewer(i.remote, i.local) ? "apply" : "ignore";
  }
  if (i.hasPendingOp) return isPristine(i.local) ? "apply-drop-op" : "conflict";
  return isNewer(i.remote, i.local) ? "apply" : "ignore";
}

// ---------------------------------------------------------------- pull

export interface PullResult {
  applied: number;
  ignored: number;
  conflicts: number;
  /** Tables the server does not have yet (migration not run); skipped, never fatal. */
  missingTables?: SyncTable[];
}

/**
 * pullSince that reads a table the server does not have yet as empty (null), so
 * one unrun migration never blocks the other tables. Other errors propagate.
 */
export async function pullPage(
  remote: SyncRemote, table: SyncTable, since: string | null, limit: number,
): Promise<BaseRow[] | null> {
  try {
    return await remote.pullSince(REMOTE_TABLE[table], since, limit);
  } catch (e) {
    if (isMissingTableError(e)) return null;
    throw e;
  }
}

/**
 * Split a record's pending ops into the signed-in owner's and other accounts'.
 * Without an owner (tests, legacy callers) every op counts as our own.
 */
export function splitOps(ops: OutboxOp[], owner?: string): { own: OutboxOp[]; foreign: OutboxOp[] } {
  if (!owner) return { own: ops, foreign: [] };
  const own: OutboxOp[] = [];
  const foreign: OutboxOp[] = [];
  for (const op of ops) (ownerOf(op, owner) === owner ? own : foreign).push(op);
  return { own, foreign };
}

/**
 * Apply one page of remote rows to Dexie. Never queues outbox ops (except to
 * drop stale ones). With `owner`, a record that has a pending change of a
 * different account is left alone: that change is held for its own account
 * and must not be overwritten or merged into this one.
 */
export async function applyRemoteRows(
  table: SyncTable, rows: BaseRow[], deviceId: string, opts: { owner?: string } = {},
): Promise<PullResult> {
  const db = getDb();
  const t = localTable(table);
  const res: PullResult = { applied: 0, ignored: 0, conflicts: 0 };
  await db.transaction("rw", [t, db.outbox, db.meta], async () => {
    for (const row of rows) {
      const remote = fromRow(table, row);
      const local = await t.get(remote.id);
      const all = await db.outbox.where("recordId").equals(remote.id).filter((o) => o.table === table).toArray();
      const { own: ops, foreign } = splitOps(all, opts.owner);
      if (local && foreign.length > 0) {
        res.ignored++;
        continue;
      }
      const resolved = (await db.meta.get(META.resolved(table, remote.id)))?.value as string | undefined;
      const d = decide({
        table, local, remote, remoteDeviceId: row.device_id, deviceId, hasPendingOp: ops.length > 0, resolvedVersion: resolved ?? null,
      });
      if (d === "apply" || d === "apply-drop-op") {
        await t.put(remote);
        if (d === "apply-drop-op") {
          await db.outbox.bulkDelete(ops.map((o) => o.opId));
          await db.meta.delete(META.conflict(table, remote.id));
        }
        res.applied++;
      } else if (d === "conflict") {
        const key = META.conflict(table, remote.id);
        const prev = (await db.meta.get(key))?.value as SyncConflict | undefined;
        const c: SyncConflict = {
          table, id: remote.id, local: local!, remote, detectedAt: prev?.detectedAt ?? new Date().toISOString(),
        };
        await db.meta.put({ key, value: c });
        res.conflicts++;
      } else {
        res.ignored++;
      }
    }
  });
  return res;
}

function shiftIso(ts: string, ms: number): string {
  const t = Date.parse(ts);
  return Number.isNaN(t) ? ts : new Date(t + ms).toISOString();
}

export interface PullOptions {
  deviceId: string;
  tables?: SyncTable[];
  pageSize?: number;
  /** Signed-in account; records with another account's pending change are left alone. */
  owner?: string;
  /** Ignore stored cursors and read every row (first sync). */
  fromScratch?: boolean;
  /** Custom per-page apply step (first sync uses its own merge rules). */
  apply?: (table: SyncTable, rows: BaseRow[]) => Promise<PullResult>;
}

export async function pullAll(remote: SyncRemote, opts: PullOptions): Promise<PullResult> {
  const db = getDb();
  const total: PullResult = { applied: 0, ignored: 0, conflicts: 0 };
  const pageSize = opts.pageSize ?? PULL_PAGE;
  const apply = opts.apply ?? ((table: SyncTable, rows: BaseRow[]) => applyRemoteRows(table, rows, opts.deviceId, { owner: opts.owner }));
  for (const table of opts.tables ?? SYNC_TABLES) {
    const cursorKey = META.cursor(table);
    const stored = opts.fromScratch ? undefined : ((await db.meta.get(cursorKey))?.value as string | undefined);
    let since: string | null = stored ? shiftIso(stored, -CURSOR_OVERLAP_MS) : null;
    let cursor = stored ?? null;
    for (let guard = 0; guard < 10_000; guard++) {
      const rows = await pullPage(remote, table, since, pageSize);
      if (rows === null) {
        (total.missingTables ??= []).push(table);
        break;
      }
      if (rows.length === 0) break;
      const r = await apply(table, rows);
      total.applied += r.applied;
      total.ignored += r.ignored;
      total.conflicts += r.conflicts;
      const last = rows[rows.length - 1].server_updated_at;
      if (last) {
        if (!cursor || Date.parse(last) >= Date.parse(cursor)) cursor = last;
        since = last;
        await db.meta.put({ key: cursorKey, value: cursor });
      }
      if (rows.length < pageSize || !last) break;
    }
  }
  return total;
}

// ---------------------------------------------------------------- push

export interface PushResult {
  pushed: number;
  failed: number;
  /** Ops held back because their record has an unresolved conflict. */
  blocked: number;
  /** Ops left queued because they belong to a different account (or to "local"). */
  held: number;
  /** Ops left queued because the server does not have their table yet (migration not run). */
  unavailable?: number;
  lastError: string | null;
  /** True when the push stopped early because the network is down. */
  offline: boolean;
  /** Table of the last failed op (error reporting). */
  lastErrorTable?: SyncTable;
  /** Sessions uploaded with status "completed" (activity logging). */
  completedSessions?: { id: string; endedAt: string | null }[];
}

async function markFailed(ops: OutboxOp[], message: string) {
  const db = getDb();
  await db.transaction("rw", db.outbox, async () => {
    for (const op of ops) {
      // modify() is a no-op when the op was replaced by a newer write meanwhile.
      await db.outbox.where("opId").equals(op.opId).modify((o) => {
        o.attempts = (o.attempts ?? 0) + 1;
        o.lastError = message.slice(0, 500);
      });
    }
  });
}

async function markDone(table: SyncTable, ops: OutboxOp[]) {
  const db = getDb();
  await db.transaction("rw", db.outbox, db.meta, async () => {
    // Delete by opId: if the record changed during the request, repo queued a
    // new op with a new opId, which stays and is pushed next time.
    await db.outbox.bulkDelete(ops.map((o) => o.opId));
    await db.meta.bulkDelete(ops.map((o) => META.resolved(table, o.recordId)));
  });
}

function noteCompleted(res: PushResult, items: { done?: { id: string; endedAt: string | null } }[]) {
  for (const it of items) if (it.done) (res.completedSessions ??= []).push(it.done);
}

/**
 * Drain the outbox: parents before children (table order), then queue order.
 * Upserts are idempotent (onConflict user_id,id), so a retried op can never
 * create a duplicate. An op is removed only after the server accepted it.
 *
 * With `owner` (the signed-in user id), only that account's ops are sent;
 * untagged ops count as the owner's (the runtime stamps them on every account
 * change, see account.ts). Every other op stays queued and is counted as held.
 */
export async function pushOutbox(
  remote: SyncRemote,
  opts: { deviceId: string; batchSize?: number; owner?: string },
): Promise<PushResult> {
  const db = getDb();
  const res: PushResult = { pushed: 0, failed: 0, blocked: 0, held: 0, lastError: null, offline: false };
  const batchSize = opts.batchSize ?? PUSH_BATCH;

  const queued = await db.outbox.toArray();
  if (queued.length === 0) return res;
  const { own: ops, foreign } = splitOps(queued, opts.owner);
  res.held = foreign.filter((o) => isSyncTable(o.table)).length;
  const conflictKeys = new Set(await db.meta.where("key").startsWith(META.conflictPrefix).primaryKeys());
  ops.sort((a, b) => tableRank(a.table) - tableRank(b.table) || a.queuedAt.localeCompare(b.queuedAt));

  // Local-only or unknown tables never leave the device.
  const stray = ops.filter((o) => !isSyncTable(o.table));
  if (stray.length) await db.outbox.bulkDelete(stray.map((o) => o.opId));

  tables: for (const table of SYNC_TABLES) {
    const tableOps = ops.filter((o) => o.table === table);
    if (tableOps.length === 0) continue;
    const t = localTable(table);
    for (let i = 0; i < tableOps.length; i += batchSize) {
      const chunk = tableOps.slice(i, i + batchSize);
      const items: { op: OutboxOp; row: BaseRow; done?: { id: string; endedAt: string | null } }[] = [];
      for (const op of chunk) {
        if (conflictKeys.has(META.conflict(table, op.recordId))) {
          res.blocked++;
          continue;
        }
        const rec = await t.get(op.recordId);
        if (!rec) {
          await db.outbox.delete(op.opId); // record vanished locally; nothing to send
          continue;
        }
        const sess = table === "sessions" ? (rec as WorkoutSession) : null;
        const done = sess?.status === "completed" ? { id: sess.id, endedAt: sess.endedAt } : undefined;
        items.push({ op, row: { ...toRow(table, rec), device_id: opts.deviceId }, done });
      }
      if (items.length === 0) continue;

      try {
        await remote.upsert(REMOTE_TABLE[table], items.map((x) => x.row));
        await markDone(table, items.map((x) => x.op));
        res.pushed += items.length;
        noteCompleted(res, items);
      } catch (e) {
        const msg = errorMessage(e);
        if (isMissingTableError(e)) {
          // Keep every op of this table queued untouched; it goes once the migration is run.
          res.unavailable = (res.unavailable ?? 0) + items.length + (tableOps.length - i - chunk.length);
          continue tables;
        }
        if (isNetworkError(e)) {
          await markFailed(items.map((x) => x.op), msg);
          res.failed += items.length;
          res.lastError = msg;
          res.lastErrorTable = table;
          res.offline = true;
          return res;
        }
        if (items.length === 1) {
          await markFailed([items[0].op], msg);
          res.failed++;
          res.lastError = msg;
          res.lastErrorTable = table;
          continue;
        }
        // Isolate the bad row(s) so one invalid record cannot block the rest.
        for (const it of items) {
          try {
            await remote.upsert(REMOTE_TABLE[table], [it.row]);
            await markDone(table, [it.op]);
            res.pushed++;
            noteCompleted(res, [it]);
          } catch (e2) {
            const m2 = errorMessage(e2);
            await markFailed([it.op], m2);
            res.failed++;
            res.lastError = m2;
            res.lastErrorTable = table;
            if (isNetworkError(e2)) {
              res.offline = true;
              return res;
            }
          }
        }
      }
    }
  }
  return res;
}

// ---------------------------------------------------------------- full cycle

export interface CycleResult {
  pull: PullResult;
  push: PushResult;
}

export async function runSyncCycle(
  remote: SyncRemote, opts: { deviceId: string; pushOnly?: boolean; owner?: string },
): Promise<CycleResult> {
  const pull = opts.pushOnly ? { applied: 0, ignored: 0, conflicts: 0 } : await pullAll(remote, opts);
  const push = await pushOutbox(remote, opts);
  return { pull, push };
}

// ---------------------------------------------------------------- conflicts

/**
 * Resolve a conflict.
 *  - "local": keep this device. The current local record is re-stamped with
 *    rev = max(local, remote) + 1 and queued, so it overwrites the cloud.
 *  - "remote": use the cloud version locally and drop the pending local change.
 */
export async function resolveConflict(table: SyncTable, id: string, choice: "local" | "remote"): Promise<void> {
  const db = getDb();
  const t = localTable(table);
  const key = META.conflict(table, id);
  await db.transaction("rw", [t, db.outbox, db.meta], async () => {
    const c = (await db.meta.get(key))?.value as SyncConflict | undefined;
    if (!c) return;
    if (choice === "local") {
      const current = (await t.get(id)) ?? c.local;
      const rec: SyncedRecord = {
        ...current,
        rev: Math.max(current.rev, c.remote.rev) + 1,
        updatedAt: new Date().toISOString(),
      };
      await t.put(rec);
      await queueOp(table, rec);
      await db.meta.put({ key: META.resolved(table, id), value: versionKey(c.remote) });
    } else {
      await t.put(c.remote);
      await db.outbox.where("recordId").equals(id).filter((o) => o.table === table).delete();
      await db.meta.delete(META.resolved(table, id));
    }
    await db.meta.delete(key);
  });
}

// ---------------------------------------------------------------- backoff

/** Failure backoff lives with the rest of the scheduling policy. */
export { backoffDelay } from "./schedule";
