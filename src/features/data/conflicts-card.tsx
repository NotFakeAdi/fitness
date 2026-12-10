"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Cloud, GitCompareArrows, Smartphone } from "lucide-react";
import { Badge, Button, Card, CardTitle, toast } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatDateTime } from "@/lib/time";
import { TABLE_LABEL, listConflicts, requestSync, resolveConflict, type SyncConflict } from "@/lib/sync";
import { toRow } from "@/lib/sync/mappers";
import { stableStringify } from "@/lib/sync/mappers";

const META_COLS = new Set(["id", "created_at", "updated_at", "rev", "device_id"]);

function short(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return v.length > 60 ? `${v.slice(0, 57)}…` : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

/** Field-level differences between the two versions (snake_case column names). */
function diff(c: SyncConflict): { field: string; local: string; remote: string }[] {
  const a = toRow(c.table, c.local) as unknown as Record<string, unknown>;
  const b = toRow(c.table, c.remote) as unknown as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const out: { field: string; local: string; remote: string }[] = [];
  for (const k of keys) {
    if (META_COLS.has(k)) continue;
    if (stableStringify(a[k]) !== stableStringify(b[k])) out.push({ field: k.replace(/_/g, " "), local: short(a[k]), remote: short(b[k]) });
  }
  return out;
}

function title(c: SyncConflict): string {
  const r = c.local as unknown as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name : typeof r.dateKey === "string" ? r.dateKey : c.id.slice(0, 8);
  return `${TABLE_LABEL[c.table]} · ${name}`;
}

export function ConflictsCard() {
  const conflicts = useLiveQuery(() => listConflicts(), []);
  const settings = useSettings();
  const tz = settings?.timezone ?? DEFAULT_TZ;
  const [busy, setBusy] = React.useState<string | null>(null);

  if (!conflicts || conflicts.length === 0) return null;

  async function resolve(c: SyncConflict, choice: "local" | "remote") {
    setBusy(`${c.table}:${c.id}`);
    try {
      await resolveConflict(c.table, c.id, choice);
      requestSync("resolve");
      toast.success(choice === "local" ? "Kept this device's version" : "Using the cloud version");
    } catch (e) {
      toast.error("Could not resolve", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="border-warn/40">
      <CardTitle action={<Badge tone="warn">{conflicts.length}</Badge>}>
        <span className="inline-flex items-center gap-2">
          <GitCompareArrows className="h-4 w-4 text-warn" /> Conflicts
        </span>
      </CardTitle>
      <p className="mb-4 text-sm text-muted">
        These records were changed both on this device and in your cloud account (from another device, or before this device was signed in)
        before they could sync. Nothing was overwritten. Pick the version to keep; the other one is discarded. Until you choose, these
        records are not uploaded.
      </p>
      <ul className="space-y-3">
        {conflicts.map((c) => {
          const rows = diff(c);
          const key = `${c.table}:${c.id}`;
          return (
            <li key={key} className="rounded-xl border border-line/70 bg-bg/40 p-3">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-ink">{title(c)}</p>
                <p className="text-xs text-muted">Found {formatDateTime(c.detectedAt, tz)}</p>
              </div>
              {rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-muted">
                      <tr>
                        <th className="py-1 pr-3 font-medium">Field</th>
                        <th className="py-1 pr-3 font-medium">This device ({formatDateTime(c.local.updatedAt, tz)})</th>
                        <th className="py-1 font-medium">Cloud ({formatDateTime(c.remote.updatedAt, tz)})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, 8).map((r) => (
                        <tr key={r.field} className="border-t border-line/50 align-top">
                          <td className="py-1 pr-3 capitalize text-muted">{r.field}</td>
                          <td className="py-1 pr-3 text-ink">{r.local}</td>
                          <td className="py-1 text-ink">{r.remote}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rows.length > 8 && <p className="mt-1 text-xs text-muted">+{rows.length - 8} more fields differ</p>}
                </div>
              ) : (
                <p className="text-xs text-muted">Only timestamps differ.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={busy === key} onClick={() => void resolve(c, "local")}>
                  <Smartphone className="h-4 w-4" /> Keep this device
                </Button>
                <Button size="sm" variant="outline" disabled={busy === key} onClick={() => void resolve(c, "remote")}>
                  <Cloud className="h-4 w-4" /> Use cloud version
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
