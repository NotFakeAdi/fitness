import type { Table } from "dexie";
import { getDb } from "../db";
import type { ID, OutboxOp, SyncedRecord, TableName } from "../types";

/** Dexie table by name (generic access for engine code). */
export function localTable(name: TableName): Table<SyncedRecord, ID> {
  return (getDb() as unknown as Record<TableName, Table<SyncedRecord, ID>>)[name];
}

/**
 * Queue an upsert for a record, mirroring lib/repo.ts: one pending op per
 * record (older ops for the same record are collapsed). Call inside a
 * transaction that includes `outbox` when it must be atomic with a write.
 */
export async function queueOp(name: TableName, rec: SyncedRecord, owner?: string): Promise<void> {
  if (name === "photos") return; // local-only blobs
  const db = getDb();
  await db.outbox.where("recordId").equals(rec.id).filter((o) => o.table === name).delete();
  const op: OutboxOp = {
    opId: crypto.randomUUID(),
    table: name,
    recordId: rec.id,
    op: "upsert",
    rev: rec.rev,
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
    ...(owner ? { owner } : {}),
  };
  await db.outbox.add(op);
}

export async function pendingOpsFor(name: TableName, id: ID): Promise<OutboxOp[]> {
  return getDb().outbox.where("recordId").equals(id).filter((o) => o.table === name).toArray();
}

/** a is newer than b: later updatedAt wins, rev breaks ties. */
export function isNewer(a: Pick<SyncedRecord, "updatedAt" | "rev">, b: Pick<SyncedRecord, "updatedAt" | "rev">): boolean {
  const ta = Date.parse(a.updatedAt);
  const tb = Date.parse(b.updatedAt);
  if (ta !== tb) return ta > tb;
  return a.rev > b.rev;
}

/** Identifies one version of a record. */
export const versionKey = (r: Pick<SyncedRecord, "updatedAt" | "rev">) => `${r.rev}|${new Date(r.updatedAt).toISOString()}`;
