import { getDb } from "./db";
import type {
  BodyweightEntry, CardioEntry, CheckIn, Exercise, Food, FoodEntry, HealthDaily, ID, MeasurementEntry, OutboxOp, Program,
  ProgressPhoto, Recommendation, SavedMeal, Settings, SyncedRecord, TableName, WorkoutExercise, WorkoutSession, WorkoutSet,
} from "./types";

/**
 * The only write path for synced data. Every write:
 *  1. stamps updatedAt (UTC) and increments rev,
 *  2. writes the record to IndexedDB,
 *  3. queues an outbox op for the sync engine,
 * all inside one IndexedDB transaction, so a crash can never leave a record
 * saved but not queued (or the reverse).
 *
 * Usage:
 *   const ex = await repo.create("exercises", { name: "...", ... });
 *   await repo.update("exercises", ex.id, { name: "New" });
 *   await repo.remove("exercises", ex.id);           // soft delete
 */

export const uuid = (): ID => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/** Table name -> record type. */
export interface TableRows {
  settings: Settings;
  exercises: Exercise;
  programs: Program;
  sessions: WorkoutSession;
  sessionExercises: WorkoutExercise;
  sets: WorkoutSet;
  recommendations: Recommendation;
  foods: Food;
  foodEntries: FoodEntry;
  meals: SavedMeal;
  bodyweights: BodyweightEntry;
  measurements: MeasurementEntry;
  photos: ProgressPhoto;
  cardio: CardioEntry;
  checkins: CheckIn;
  healthDaily: HealthDaily;
}
export type Row<T extends TableName> = TableRows[T];
export type NewRecord<R> = Omit<R, "id" | "createdAt" | "updatedAt" | "deletedAt" | "rev"> & { id?: ID };

function table(name: TableName) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (getDb() as any)[name] as import("dexie").Table<SyncedRecord, ID>;
}

/** Tables whose rows never leave the device (blobs). */
const LOCAL_ONLY: TableName[] = ["photos"];

async function queue(name: TableName, rec: SyncedRecord) {
  if (LOCAL_ONLY.includes(name)) return;
  const db = getDb();
  // Collapse: one pending op per record is enough; the latest rev wins.
  await db.outbox.where("recordId").equals(rec.id).filter((o) => o.table === name).delete();
  const op: OutboxOp = {
    opId: uuid(),
    table: name,
    recordId: rec.id,
    op: "upsert",
    rev: rec.rev,
    queuedAt: nowIso(),
    attempts: 0,
    lastError: null,
  };
  await db.outbox.add(op);
}

function allTables(name: TableName) {
  const db = getDb();
  return [table(name), db.outbox];
}

export async function create<T extends TableName>(name: T, data: NewRecord<Row<T>>): Promise<Row<T>> {
  const t = nowIso();
  const rec = { ...data, id: data.id ?? uuid(), createdAt: t, updatedAt: t, deletedAt: null, rev: 1 } as unknown as Row<T>;
  await getDb().transaction("rw", allTables(name), async () => {
    await table(name).add(rec);
    await queue(name, rec);
  });
  return rec;
}

/** Insert or fully replace a record (keeps createdAt if it exists). */
export async function put<T extends TableName>(name: T, data: NewRecord<Row<T>> & { id: ID }): Promise<Row<T>> {
  let out!: Row<T>;
  await getDb().transaction("rw", allTables(name), async () => {
    const prev = await table(name).get(data.id);
    const t = nowIso();
    out = {
      ...data,
      createdAt: prev?.createdAt ?? t,
      updatedAt: t,
      deletedAt: (data as Partial<SyncedRecord>).deletedAt ?? null,
      rev: (prev?.rev ?? 0) + 1,
    } as unknown as Row<T>;
    await table(name).put(out);
    await queue(name, out);
  });
  return out;
}

export async function update<T extends TableName>(name: T, id: ID, patch: Partial<Row<T>>): Promise<Row<T> | undefined> {
  let out: Row<T> | undefined;
  await getDb().transaction("rw", allTables(name), async () => {
    const prev = await table(name).get(id);
    if (!prev) return;
    out = { ...prev, ...patch, id, updatedAt: nowIso(), rev: prev.rev + 1 } as unknown as Row<T>;
    await table(name).put(out);
    await queue(name, out);
  });
  return out;
}

/** Soft delete. The record stays (deletedAt set) so the deletion syncs and can be undone. */
export async function remove(name: TableName, id: ID) {
  return update(name, id, { deletedAt: nowIso() } as never);
}

export async function restore(name: TableName, id: ID) {
  return update(name, id, { deletedAt: null } as never);
}

/** Batch several writes in one transaction (all or nothing). */
export async function batch(tables: TableName[], fn: () => Promise<void>) {
  const db = getDb();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await db.transaction("rw", [...tables.map((n) => (db as any)[n]), db.outbox], fn);
}

/** Filter helper: hide soft-deleted rows. */
export const alive = <R extends { deletedAt: string | null }>(r: R) => !r.deletedAt;

export const repo = { create, put, update, remove, restore, batch, uuid, nowIso, alive };
