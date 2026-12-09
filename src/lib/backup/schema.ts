import { z } from "zod";
import { SYNC_TABLES, type SyncTable } from "../sync/tables";

export const BACKUP_FORMAT = "dusk-backup";
export const BACKUP_VERSION = 1;

/** Fields every record must have; the rest of the record is kept as-is. */
export const recordSchema = z.looseObject({
  id: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
  rev: z.number().int().nonnegative(),
});

export const photoSchema = z.looseObject({
  id: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
  rev: z.number().int().nonnegative(),
  dateKey: z.string(),
  pose: z.string(),
  mime: z.string(),
  note: z.string(),
  /** Image bytes, base64 encoded. */
  dataBase64: z.string(),
});

const tableShape = Object.fromEntries(SYNC_TABLES.map((t) => [t, z.array(recordSchema).optional()])) as {
  [T in SyncTable]: z.ZodOptional<z.ZodArray<typeof recordSchema>>;
};

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  app: z.string().optional(),
  exportedAt: z.iso.datetime({ offset: true }),
  includesPhotos: z.boolean(),
  tables: z.object({
    ...tableShape,
    photos: z.array(photoSchema).optional(),
  }),
});

export type BackupFile = z.infer<typeof backupSchema>;
export type BackupPhoto = z.infer<typeof photoSchema>;

export type ParseResult =
  | { ok: true; backup: BackupFile; ignoredTables: string[] }
  | { ok: false; error: string };

/** Validate an untrusted backup (already JSON-parsed). Rejects other formats and versions. */
export function parseBackup(input: unknown): ParseResult {
  if (!input || typeof input !== "object") return { ok: false, error: "This file is not a Dusk backup." };
  const head = input as { format?: unknown; version?: unknown; tables?: unknown };
  if (head.format !== BACKUP_FORMAT) return { ok: false, error: "This file is not a Dusk backup (missing format marker)." };
  if (typeof head.version !== "number") return { ok: false, error: "The backup has no version number." };
  if (head.version > BACKUP_VERSION) {
    return { ok: false, error: `This backup was made by a newer version of Dusk (format v${head.version}). Update the app, then try again.` };
  }
  if (head.version !== BACKUP_VERSION) return { ok: false, error: `Unsupported backup version v${head.version}.` };

  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".") || "file";
    return { ok: false, error: `The backup is damaged or incomplete (${where}: ${issue?.message ?? "invalid"}).` };
  }
  const known = new Set<string>([...SYNC_TABLES, "photos"]);
  const ignoredTables = head.tables && typeof head.tables === "object" ? Object.keys(head.tables).filter((k) => !known.has(k)) : [];
  return { ok: true, backup: parsed.data, ignoredTables };
}

/** Parse backup text (JSON). */
export function parseBackupText(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not valid JSON." };
  }
  return parseBackup(json);
}
