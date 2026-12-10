"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, FileJson, FileSpreadsheet, Upload } from "lucide-react";
import { Badge, Button, Card, CardTitle, Confirm, Sheet, Switch, toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatDateTime } from "@/lib/time";
import { TABLE_LABEL, relativeTime, useNow } from "@/lib/sync";
import { META } from "@/lib/sync/meta";
import { backupFileName, exportBackup, markBackupDone, photoStats, previewRestore, restoreBackup, type TablePreview } from "@/lib/backup/backup";
import { CSV_KINDS, buildCsv, type CsvKind } from "@/lib/backup/csv";
import { downloadText, formatBytes } from "@/lib/backup/files";
import { parseBackupText, type BackupFile } from "@/lib/backup/schema";

const PHOTO_WARN_BYTES = 25 * 1024 * 1024;

export function BackupCard() {
  const settings = useSettings();
  const tz = settings?.timezone ?? DEFAULT_TZ;
  const now = useNow(60_000);
  const lastBackupAt = useLiveQuery(async () => ((await getDb().meta.get(META.lastBackupAt))?.value as string | undefined) ?? null, []);
  const photos = useLiveQuery(() => photoStats(), []);
  const [includePhotos, setIncludePhotos] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  // restore
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [pending, setPending] = React.useState<{ name: string; backup: BackupFile; preview: TablePreview[]; ignored: string[] } | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  async function doExport() {
    setBusy(true);
    try {
      const file = await exportBackup({ includePhotos });
      const text = JSON.stringify(file);
      downloadText(backupFileName(), text, "application/json");
      await markBackupDone(file.exportedAt);
      toast.success("Backup downloaded", { body: `${formatBytes(text.length)}. Keep it somewhere other than this device.` });
    } catch (e) {
      toast.error("Export failed", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function onPick(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = parseBackupText(await file.text());
      if (!parsed.ok) {
        toast.error("Cannot restore this file", { body: parsed.error, duration: 8000 });
        return;
      }
      const preview = await previewRestore(parsed.backup);
      setPending({ name: file.name, backup: parsed.backup, preview, ignored: parsed.ignoredTables });
    } catch (e) {
      toast.error("Cannot read this file", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function doRestore() {
    if (!pending) return;
    try {
      const res = await restoreBackup(pending.backup);
      const added = res.reduce((n, r) => n + r.added, 0);
      const updated = res.reduce((n, r) => n + r.updated, 0);
      toast.success("Backup restored", { body: `${added} added, ${updated} updated. Newer records on this device were kept.` });
      setPending(null);
    } catch (e) {
      toast.error("Restore failed; nothing in that table was changed", { body: e instanceof Error ? e.message : String(e) });
    }
  }

  const photoBig = (photos?.bytes ?? 0) > PHOTO_WARN_BYTES;
  const totals = pending?.preview.reduce((a, p) => ({ added: a.added + p.added, updated: a.updated + p.updated }), { added: 0, updated: 0 });

  return (
    <Card>
      <CardTitle action={lastBackupAt ? <Badge tone="neutral">Last {relativeTime(lastBackupAt, now)}</Badge> : <Badge tone="warn">Never backed up to a file</Badge>}>
        Backup file
      </CardTitle>
      <p className="mb-3 text-sm text-muted">
        A full JSON copy of everything (workouts, food, body, settings, including deleted items so restores stay accurate). Works with or
        without cloud sync.
        {lastBackupAt && <> Last export: <span className="text-ink">{formatDateTime(lastBackupAt, tz)}</span>.</>}
      </p>

      <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-line/60 bg-bg/40 p-3">
        <div className="min-w-0 text-sm">
          <p className="font-medium text-ink">Include progress photos</p>
          <p className="text-xs text-muted">
            {photos?.count ? `${photos.count} photo${photos.count === 1 ? "" : "s"}, ${formatBytes(photos.bytes)} (about a third larger in the file).` : "No photos stored."}{" "}
            Photos never sync to the cloud; this file is their only backup.
          </p>
          {includePhotos && photoBig && <p className="mt-1 text-xs text-warn">Large file: the download may be slow and some phones may struggle to save it.</p>}
        </div>
        <Switch checked={includePhotos} onCheckedChange={setIncludePhotos} label="Include progress photos" />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void doExport()} disabled={busy}>
          <Download className="h-4 w-4" /> {busy ? "Preparing…" : "Export backup"}
        </Button>
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <Upload className="h-4 w-4" /> Restore from file
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      </div>

      <Sheet
        open={!!pending}
        onOpenChange={(v) => !v && setPending(null)}
        title="Restore backup"
        description={pending ? `${pending.name} · exported ${formatDateTime(pending.backup.exportedAt, tz)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button onClick={() => setConfirmOpen(true)} disabled={!totals || totals.added + totals.updated === 0}>
              <FileJson className="h-4 w-4" /> Restore
            </Button>
          </>
        }
      >
        {pending && (
          <div className="space-y-3 text-sm">
            <p className="text-muted">
              Merge by record: anything missing here is added; a record is replaced only when the backup&apos;s copy is newer. Nothing is
              deleted. Restored records sync to the cloud when sync is on.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Table</th>
                    <th className="py-1.5 pr-3 text-right font-medium">In file</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Add</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Update</th>
                    <th className="py-1.5 text-right font-medium">Keep local</th>
                  </tr>
                </thead>
                <tbody className="tnum">
                  {pending.preview.map((p) => (
                    <tr key={p.table} className="border-t border-line/50">
                      <td className="py-1.5 pr-3 text-ink">{TABLE_LABEL[p.table]}</td>
                      <td className="py-1.5 pr-3 text-right">{p.inBackup}</td>
                      <td className="py-1.5 pr-3 text-right text-good">{p.added || "–"}</td>
                      <td className="py-1.5 pr-3 text-right text-info">{p.updated || "–"}</td>
                      <td className="py-1.5 text-right text-muted">{p.skipped || "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pending.preview.length === 0 && <p className="text-muted">The file contains no records.</p>}
            {pending.ignored.length > 0 && <p className="text-xs text-warn">Ignored unknown sections: {pending.ignored.join(", ")}.</p>}
            {totals && totals.added + totals.updated === 0 && <p className="text-good">This device already has everything in the file.</p>}
          </div>
        )}
      </Sheet>
      <Confirm
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Restore this backup?"
        body={
          totals
            ? `${totals.added} ${totals.added === 1 ? "record" : "records"} will be added and ${totals.updated} replaced by newer copies from the file.`
            : undefined
        }
        confirmLabel="Restore"
        onConfirm={doRestore}
      />
    </Card>
  );
}

export function CsvCard() {
  const [busy, setBusy] = React.useState<CsvKind | null>(null);
  async function run(kind: CsvKind, file: string) {
    setBusy(kind);
    try {
      downloadText(file, await buildCsv(kind), "text/csv;charset=utf-8");
    } catch (e) {
      toast.error("Export failed", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }
  return (
    <Card>
      <CardTitle>Spreadsheet export</CardTitle>
      <p className="mb-3 text-sm text-muted">CSV files for Excel, Numbers or Sheets. Values are in kg, cm, km and kcal; unknown values are left blank. Not a backup: use the JSON file to restore.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {CSV_KINDS.map((k) => (
          <Button key={k.kind} variant="secondary" className="justify-start" disabled={busy !== null} onClick={() => void run(k.kind, k.file)}>
            <FileSpreadsheet className="h-4 w-4 text-peach" /> {busy === k.kind ? "Preparing…" : k.label}
          </Button>
        ))}
      </div>
    </Card>
  );
}
