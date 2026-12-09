import { getDb } from "../db";
import type { SyncedRecord } from "../types";
import type { SyncTable } from "./tables";

/** Keys the sync and backup modules keep in the `meta` table. */
export const META = {
  deviceId: "sync:deviceId",
  userId: "sync:userId",
  lastSyncedAt: "sync:lastSyncedAt",
  lastError: "sync:lastError",
  cursor: (t: SyncTable) => `sync:cursor:${t}`,
  cursorPrefix: "sync:cursor:",
  resolved: (t: SyncTable, id: string) => `sync:resolved:${t}:${id}`,
  resolvedPrefix: "sync:resolved:",
  conflict: (t: SyncTable, id: string) => `conflict:${t}:${id}`,
  conflictPrefix: "conflict:",
  lastBackupAt: "backup:lastAt",
  persistRequested: "storage:persistRequested",
} as const;

export interface SyncConflict {
  table: SyncTable;
  id: string;
  /** Local version when the conflict was detected (the live row may be newer). */
  local: SyncedRecord;
  /** Cloud version, already mapped to the local shape. */
  remote: SyncedRecord;
  detectedAt: string;
}

export interface StoredError {
  message: string;
  at: string;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await getDb().meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await getDb().meta.put({ key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  await getDb().meta.delete(key);
}

export async function deleteMetaPrefix(prefix: string): Promise<void> {
  await getDb().meta.where("key").startsWith(prefix).delete();
}

/** Stable id for this browser profile; used to recognise our own echoes on pull. */
export async function getDeviceId(): Promise<string> {
  const db = getDb();
  return db.transaction("rw", db.meta, async () => {
    const row = await db.meta.get(META.deviceId);
    if (row && typeof row.value === "string") return row.value;
    const id = crypto.randomUUID();
    await db.meta.put({ key: META.deviceId, value: id });
    return id;
  });
}

export async function listConflicts(): Promise<SyncConflict[]> {
  const rows = await getDb().meta.where("key").startsWith(META.conflictPrefix).toArray();
  return rows.map((r) => r.value as SyncConflict).sort((a, b) => a.detectedAt.localeCompare(b.detectedAt));
}
