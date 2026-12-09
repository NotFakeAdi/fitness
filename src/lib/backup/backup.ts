/**
 * Full JSON backup and merge-restore.
 *
 * Export: every synced table (soft-deleted rows included, so deletions survive
 * a restore), optionally photos as base64. The outbox and meta are not
 * exported: they are device state, not data.
 *
 * Restore merges by id: a backup record replaces the local one only when it is
 * newer (later updatedAt, tie-break rev). Restored records keep their original
 * timestamps, get rev = max(local + 1, backup), and are queued in the outbox so
 * they sync like any other write. Photos are restored locally only.
 */
import { getDb } from "../db";
import type { OutboxOp, ProgressPhoto, SyncedRecord } from "../types";
import { META } from "../sync/meta";
import { isNewer, localTable } from "../sync/outbox";
import { SYNC_TABLES, type SyncTable } from "../sync/tables";
import { BACKUP_FORMAT, BACKUP_VERSION, type BackupFile, type BackupPhoto } from "./schema";

// ---------------------------------------------------------------- base64

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------- export

export interface PhotoStats {
  count: number;
  bytes: number;
}

/** Number and total size of stored progress photos (for the export size warning). */
export async function photoStats(): Promise<PhotoStats> {
  let bytes = 0;
  let count = 0;
  await getDb().photos.each((p) => {
    count++;
    bytes += p.blob?.size ?? 0;
  });
  return { count, bytes };
}

export async function exportBackup(opts: { includePhotos?: boolean } = {}): Promise<BackupFile> {
  const db = getDb();
  const tables: BackupFile["tables"] = {};
  for (const t of SYNC_TABLES) {
    tables[t] = (await localTable(t).toArray()) as BackupFile["tables"][SyncTable];
  }
  if (opts.includePhotos) {
    const photos: BackupPhoto[] = [];
    for (const p of await db.photos.toArray()) {
      const { blob, ...rest } = p;
      const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
      photos.push({ ...rest, dataBase64: bytesToBase64(bytes) });
    }
    tables.photos = photos;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: "Dusk",
    exportedAt: new Date().toISOString(),
    includesPhotos: opts.includePhotos === true,
    tables,
  };
}

export async function markBackupDone(at = new Date().toISOString()) {
  await getDb().meta.put({ key: META.lastBackupAt, value: at });
}

export function backupFileName(at = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `dusk-backup-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.json`;
}

// ---------------------------------------------------------------- preview

export type RestoreTable = SyncTable | "photos";

export interface TablePreview {
  table: RestoreTable;
  inBackup: number;
  /** Not on this device yet. */
  added: number;
  /** Newer in the backup; will replace the local copy. */
  updated: number;
  /** Same or older than the local copy; left alone. */
  skipped: number;
}

type Plan = { table: RestoreTable; add: SyncedRecord[]; replace: { rec: SyncedRecord; local: SyncedRecord }[]; skipped: number };

async function planTable(table: RestoreTable, records: SyncedRecord[]): Promise<Plan> {
  const t = localTable(table);
  const locals = await t.bulkGet(records.map((r) => r.id));
  const plan: Plan = { table, add: [], replace: [], skipped: 0 };
  // food entries: never create a second entry for the same UI action (unique clientOpId)
  let takenOpIds: Map<string, string> | null = null;
  if (table === "foodEntries") {
    takenOpIds = new Map();
    await getDb().foodEntries.each((e) => takenOpIds!.set(e.clientOpId, e.id));
  }
  records.forEach((rec, i) => {
    const local = locals[i];
    if (takenOpIds) {
      const owner = takenOpIds.get((rec as unknown as { clientOpId: string }).clientOpId);
      if (owner && owner !== rec.id) {
        plan.skipped++;
        return;
      }
    }
    if (!local) plan.add.push(rec);
    else if (isNewer(rec, local)) plan.replace.push({ rec, local });
    else plan.skipped++;
  });
  return plan;
}

function backupTables(b: BackupFile): { table: RestoreTable; records: SyncedRecord[] }[] {
  const out: { table: RestoreTable; records: SyncedRecord[] }[] = [];
  for (const t of SYNC_TABLES) {
    const recs = b.tables[t];
    if (recs?.length) out.push({ table: t, records: recs as unknown as SyncedRecord[] });
  }
  if (b.tables.photos?.length) out.push({ table: "photos", records: b.tables.photos as unknown as SyncedRecord[] });
  return out;
}

export async function previewRestore(b: BackupFile): Promise<TablePreview[]> {
  const out: TablePreview[] = [];
  for (const { table, records } of backupTables(b)) {
    const p = await planTable(table, records);
    out.push({ table, inBackup: records.length, added: p.add.length, updated: p.replace.length, skipped: p.skipped });
  }
  return out;
}

// ---------------------------------------------------------------- restore

function photoFromBackup(p: BackupPhoto): ProgressPhoto {
  const { dataBase64, ...rest } = p;
  return { ...(rest as unknown as Omit<ProgressPhoto, "blob">), blob: new Blob([base64ToBytes(dataBase64)], { type: p.mime }) };
}

/** Merge a validated backup into this device. Returns what was done per table. */
export async function restoreBackup(b: BackupFile): Promise<TablePreview[]> {
  const db = getDb();
  const result: TablePreview[] = [];
  for (const { table, records } of backupTables(b)) {
    const t = localTable(table);
    await db.transaction("rw", [t, db.outbox, db.foodEntries], async () => {
      const plan = await planTable(table, records);
      const now = new Date().toISOString();
      const toWrite: SyncedRecord[] = [
        ...plan.add.map((r) => ({ ...r })),
        ...plan.replace.map(({ rec, local }) => ({ ...rec, rev: Math.max(local.rev + 1, rec.rev) })),
      ];
      if (table === "photos") {
        await t.bulkPut(toWrite.map((r) => photoFromBackup(r as unknown as BackupPhoto) as unknown as SyncedRecord));
      } else if (toWrite.length) {
        await t.bulkPut(toWrite);
        const ids = toWrite.map((r) => r.id);
        await db.outbox.where("recordId").anyOf(ids).filter((o) => o.table === table).delete();
        const ops: OutboxOp[] = toWrite.map((r) => ({
          opId: crypto.randomUUID(), table, recordId: r.id, op: "upsert", rev: r.rev, queuedAt: now, attempts: 0, lastError: null,
        }));
        await db.outbox.bulkAdd(ops);
      }
      result.push({ table, inBackup: records.length, added: plan.add.length, updated: plan.replace.length, skipped: plan.skipped });
    });
  }
  return result;
}
