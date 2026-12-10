/**
 * Which account a pending change belongs to, and what happens to local data
 * when the signed-in account changes. Pure Dexie code (no Supabase, no React).
 *
 * Ownership rule (also in docs/SYNC.md, "Accounts and pending changes"):
 *  - Every outbox op belongs to one owner: a Supabase user id, or LOCAL_OWNER
 *    for changes made while signed out (or before sync was ever set up).
 *  - Writes do not stamp the owner themselves. An op without `owner` belongs to
 *    the device's current owner (meta "sync:owner"). Whenever the owner changes
 *    (sign-in, sign-out, different account), setOwner() first stamps every
 *    untagged op with the outgoing owner, so nothing changes hands silently.
 *  - The engine only pushes ops whose owner is the signed-in user. Ops of any
 *    other account stay queued ("held") until that account signs in again.
 *  - LOCAL_OWNER ops move into an account only through adoptLocalOps(): after
 *    the first-sync step for that account (every choice keeps and uploads the
 *    signed-out changes that survive it), or automatically when the account
 *    signing in is the same one the device last synced with.
 */
import { getDb } from "../db";
import type { OutboxOp } from "../types";
import { META, getMeta } from "./meta";
import { SYNC_TABLES } from "./tables";

/** Owner of changes made while no account is signed in. */
export const LOCAL_OWNER = "local";

/** The device's current owner (who untagged ops belong to). */
export async function getOwner(): Promise<string> {
  const owner = await getMeta<string>(META.owner);
  if (owner) return owner;
  // Devices from before ownership existed: untagged ops belong to the account
  // that last synced here, if any.
  return (await getMeta<string>(META.userId)) ?? LOCAL_OWNER;
}

/** Effective owner of one op, given the device's current owner. */
export const ownerOf = (op: Pick<OutboxOp, "owner">, current: string): string => op.owner ?? current;

/**
 * Switch the device's owner. Untagged ops are stamped with the outgoing owner
 * first, so they stay with the account (or "local") that made them.
 */
export async function setOwner(next: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.outbox, db.meta, async () => {
    const current = await getOwner();
    if (current === next && (await db.meta.get(META.owner))) return;
    if (current !== next) {
      await db.outbox.filter((o) => !o.owner).modify((o) => {
        o.owner = current;
      });
    }
    await db.meta.put({ key: META.owner, value: next });
  });
}

/** Move signed-out changes ("local" ops) into an account. Returns how many moved. */
export async function adoptLocalOps(userId: string): Promise<number> {
  return getDb().outbox.filter((o) => o.owner === LOCAL_OWNER).modify((o) => {
    o.owner = userId;
  });
}

export interface HeldSummary {
  /** Ops queued for an account other than the current owner (never pushed now). */
  held: number;
  /** Owners of those ops (user ids). */
  owners: string[];
  /** Signed-out changes waiting for an account. */
  local: number;
}

/** Pending changes that the current owner will not upload. */
export async function heldSummary(): Promise<HeldSummary> {
  const db = getDb();
  const current = await getOwner();
  const ops = await db.outbox.toArray();
  const owners = new Set<string>();
  let held = 0;
  let local = 0;
  for (const op of ops) {
    const o = ownerOf(op, current);
    if (o === current) continue;
    if (o === LOCAL_OWNER) {
      local++;
      continue;
    }
    held++;
    owners.add(o);
  }
  return { held, owners: [...owners], local };
}

export interface WipeOptions {
  /** Also delete progress photos (they are local-only and never synced). Default false. */
  includePhotos?: boolean;
}

/**
 * "Remove this account's data from this device": clears every synced table,
 * the whole outbox, sync cursors, conflicts and account bookkeeping, and the
 * first-run marker so the app re-seeds its reference data (settings defaults,
 * the programme, the exercise library) on the next start. The device id, the
 * last-backup time and storage flags are kept. Photos only with includePhotos.
 */
export async function wipeLocalAccountData(opts: WipeOptions = {}): Promise<void> {
  const db = getDb();
  const tables = [...SYNC_TABLES.map((t) => db.table(t)), db.outbox, db.meta, ...(opts.includePhotos ? [db.photos] : [])];
  await db.transaction("rw", tables, async () => {
    for (const t of SYNC_TABLES) await db.table(t).clear();
    await db.outbox.clear();
    if (opts.includePhotos) await db.photos.clear();
    for (const prefix of [
      META.cursorPrefix, META.conflictPrefix, META.resolvedPrefix, META.firstSyncPrefix, META.firstSyncPendingPrefix, "sync:accountEmail:",
    ]) {
      await db.meta.where("key").startsWith(prefix).delete();
    }
    await db.meta.bulkDelete([META.userId, META.owner, META.lastSyncedAt, META.lastError, META.bootstrapDone]);
  });
}
