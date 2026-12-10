"use client";
import * as React from "react";
import { Cloud, GitMerge, Smartphone, Users } from "lucide-react";
import { Badge, Button, Card, CardTitle, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  SYNC_TABLES, TABLE_LABEL, chooseFirstSync, getSyncSnapshot, useSyncStatus, type FirstSyncChoice, type FirstSyncPreflight,
} from "@/lib/sync";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Per-table counts, this device vs the cloud, for tables that have any. */
function CountsTable({ pf }: { pf: FirstSyncPreflight }) {
  const rows = SYNC_TABLES.filter((t) => (pf.local[t] ?? 0) + (pf.remote[t] ?? 0) > 0);
  if (rows.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-1 pr-3 font-medium">Records</th>
            <th className="py-1 pr-3 text-right font-medium">This device</th>
            <th className="py-1 text-right font-medium">Cloud</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t} className="border-t border-line/50">
              <td className="py-1 pr-3 text-muted">{TABLE_LABEL[t]}</td>
              <td className="tnum py-1 pr-3 text-right text-ink">{pf.local[t] ?? 0}</td>
              <td className="tnum py-1 text-right text-ink">{pf.remote[t] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface OptionDef {
  value: FirstSyncChoice;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}

function options(pf: FirstSyncPreflight): OptionDef[] {
  const prev = pf.previousAccount ?? "the account that was signed in before";
  if (pf.reason === "other-account" && pf.remoteTotal === 0) {
    return [
      {
        value: "merge",
        icon: GitMerge,
        title: "Add them to this account",
        body: "Upload the changes made while signed out to this account.",
      },
      {
        value: "keep-cloud",
        icon: Users,
        title: `Keep them for ${prev}`,
        body: "Nothing is uploaded to this account. The changes stay on this device and upload when that account signs in again.",
      },
    ];
  }
  return [
    {
      value: "merge",
      icon: GitMerge,
      title: "Merge, keeping the newest",
      body: "Everything from both sides is kept. Where the same record differs, the edited or newer copy wins; records edited on both sides are listed under Conflicts for you to pick.",
    },
    {
      value: "keep-local",
      icon: Smartphone,
      title: "Keep this device",
      body: "Upload this device's data. Where the same record exists on both sides, this device's copy replaces the cloud's.",
    },
    {
      value: "keep-cloud",
      icon: Cloud,
      title: "Keep cloud",
      body:
        pf.previousUserId
          ? `Download the cloud data. Where the same record exists on both sides, the cloud's copy replaces this device's. Changes made while signed out that the cloud does not have stay queued for ${prev}.`
          : "Download the cloud data. Where the same record exists on both sides, the cloud's copy replaces this device's. Records only on this device are kept and uploaded.",
    },
  ];
}

/**
 * Shown while an account's first sync on this device is paused because both
 * sides hold data (or signed-out changes would move into a different account).
 * Nothing is pulled or pushed until a choice is made here.
 */
export function FirstSyncCard() {
  const s = useSyncStatus();
  const pf = s.firstSync;
  const [choice, setChoice] = React.useState<FirstSyncChoice>("merge");
  const [removeLocalOnly, setRemoveLocalOnly] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  if (!pf || !s.userId) return null;
  const opts = options(pf);
  const selected = opts.some((o) => o.value === choice) ? choice : "merge";
  const otherAccount = pf.reason === "other-account" && pf.remoteTotal === 0;

  async function apply() {
    setBusy(true);
    try {
      await chooseFirstSync(selected, { removeLocalOnly: selected === "keep-cloud" && removeLocalOnly });
      const after = getSyncSnapshot();
      if (after.lastError) toast.error("Sync did not finish", { body: `${after.lastError} Your choice is saved and will be retried.` });
      else toast.success("Sync set up", { body: after.conflicts > 0 ? "Some records need your choice under Conflicts." : "This device is now synced." });
    } catch (e) {
      toast.error("Could not start sync", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="first-sync" className="border-warn/40">
      <CardTitle action={<Badge tone="warn">Sync paused</Badge>}>
        {otherAccount ? "Changes made while signed out" : "This device and your cloud both have data"}
      </CardTitle>
      <div className="space-y-4 text-sm">
        <p className="text-muted">
          {otherAccount ? (
            <>
              This device has {plural(pf.localTotal, "change")} made while signed out, after{" "}
              <span className="text-ink">{pf.previousAccount ?? "a different account"}</span> was last synced here. They are not added to{" "}
              <span className="text-ink">{s.email ?? "this account"}</span> unless you say so.
            </>
          ) : (
            <>
              Signing in did not change anything yet. This device has {plural(pf.localTotal, "record")} that are not in the cloud
              account, and the cloud has {plural(pf.remoteTotal, "record")}
              {pf.overlap > 0 ? <>; {plural(pf.overlap, "record")} exist on both sides with different content</> : null}. Choose how to
              combine them. Built-in exercises and untouched defaults are not counted.
            </>
          )}
        </p>

        <CountsTable pf={pf} />

        <div role="radiogroup" aria-label="How to combine the data" className="space-y-2">
          {opts.map((o) => {
            const Icon = o.icon;
            const on = selected === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setChoice(o.value)}
                className={cn(
                  "flex w-full gap-3 rounded-xl border p-3 text-left transition-colors",
                  on ? "border-peach/60 bg-peach/10" : "border-line/70 bg-bg/40 hover:bg-white/5",
                )}
              >
                <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", on ? "text-peach" : "text-muted")} />
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{o.title}</span>
                  <span className="mt-0.5 block text-muted">{o.body}</span>
                </span>
              </button>
            );
          })}
        </div>

        {selected === "keep-cloud" && !otherAccount && (
          <label className="flex items-start gap-2 text-muted">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-peach"
              checked={removeLocalOnly}
              onChange={(e) => setRemoveLocalOnly(e.target.checked)}
            />
            <span>
              Also remove records that only exist on this device. <span className="text-warn">They are deleted, not uploaded.</span> Progress photos
              are never touched.
            </span>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void apply()} disabled={busy || !s.online}>
            {busy ? "Syncing…" : "Continue"}
          </Button>
          {!s.online && <span className="text-xs text-muted">You are offline. Choose when you are back online.</span>}
        </div>
      </div>
    </Card>
  );
}
