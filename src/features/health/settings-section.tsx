"use client";
/** Settings → Apple Health: personal token for the iOS Shortcuts bridge, status and setup guide. */
import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownToLine, ArrowUpFromLine, KeyRound, ShieldAlert } from "lucide-react";
import { Badge, Button, Confirm, Skeleton, toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { useSyncStatus } from "@/lib/sync";
import { createHealthToken, fetchHealthStatus, revokeHealthToken, type HealthBridgeStatus } from "./api";
import { CopyButton } from "./copy";
import { ShortcutGuide } from "./shortcut-guide";

export const healthSummary = () => "iPhone Shortcuts";

function ago(iso: string | null): string {
  if (!iso) return "Never";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "Never";
  const min = Math.round(ms / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function useOrigin(): string {
  return React.useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
}

export function HealthSection() {
  const sync = useSyncStatus();
  const signedIn = sync.configured && !!sync.userId;
  const origin = useOrigin();
  const days = useLiveQuery(async () => (await getDb().healthDaily.toArray()).filter((r) => !r.deletedAt).length, []);

  const [status, setStatus] = React.useState<HealthBridgeStatus | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState<"replace" | "disconnect" | null>(null);

  const load = React.useCallback(async () => {
    try {
      setStatus(await fetchHealthStatus());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  React.useEffect(() => {
    if (!signedIn) return;
    let live = true;
    fetchHealthStatus().then(
      (s) => { if (live) { setStatus(s); setError(null); } },
      (e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); },
    );
    return () => { live = false; };
  }, [signedIn]);

  async function create() {
    setBusy(true);
    try {
      setToken(await createHealthToken());
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    try {
      await revokeHealthToken();
      setToken(null);
      await load();
      toast.info("Apple Health disconnected");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  if (!signedIn) {
    return (
      <p className="text-sm text-muted">
        {!sync.configured ? "Apple Health sync needs an account, and this build has none." : !sync.authChecked ? "Checking sign-in…" : (
          <>
            Apple Health sync needs an account.{" "}
            <Link href="/profile/data" className="font-semibold text-peach underline-offset-2 hover:underline">Sign in</Link>
          </>
        )}
      </p>
    );
  }

  const connected = status?.hasToken === true;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Two iPhone Shortcuts move data both ways: workouts, weight and meals go to Apple Health; steps, sleep, resting heart rate and HRV come back.
      </p>

      <div className="rounded-xl border border-line/60 bg-bg/40 p-4">
        {!status && !error ? (
          <Skeleton className="h-16" />
        ) : error ? (
          <div className="flex items-start gap-2.5 text-sm">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
            <div className="min-w-0">
              <p className="text-ink">{error}</p>
              <Button variant="ghost" size="sm" className="-ml-3 mt-1" onClick={() => void load()}>Try again</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-ink">Status</p>
                {connected ? <Badge tone="good">Connected</Badge> : <Badge>Not connected</Badge>}
              </div>
              {connected && status?.createdAt && <p className="text-xs text-muted">Token from {ago(status.createdAt).toLowerCase()}</p>}
            </div>
            {connected && (
              <dl className="mt-3 grid gap-2 sm:grid-cols-3">
                <StatusItem icon={<ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden />} label="Last sent to Health" value={ago(status?.lastPullAt ?? null)} />
                <StatusItem icon={<ArrowDownToLine className="h-3.5 w-3.5" aria-hidden />} label="Last received" value={ago(status?.lastPushAt ?? null)} />
                <StatusItem label="Days on this device" value={days === undefined ? "–" : String(days)} />
              </dl>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {connected ? (
                <>
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => setConfirm("replace")}><KeyRound className="h-4 w-4" /> Replace token</Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirm("disconnect")} className="text-bad hover:text-bad">Disconnect</Button>
                </>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => void create()}><KeyRound className="h-4 w-4" /> {busy ? "Creating…" : "Create token"}</Button>
              )}
            </div>
          </>
        )}
      </div>

      {token && (
        <div className="rounded-xl border border-peach/40 bg-peach/5 p-4" role="status">
          <p className="text-sm font-semibold text-ink">Your token</p>
          <p className="mt-0.5 text-xs text-muted">Copy it now and paste it into both Shortcuts. It will not be shown again.</p>
          <div className="mt-3 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-line/70 bg-bg/60 px-3 py-2 font-mono text-[13px] text-ink select-all">{token}</code>
            <CopyButton value={token} label="Copy token" />
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">Set up on your iPhone</p>
        <ShortcutGuide origin={origin} token={token} />
      </div>

      <Confirm
        open={confirm === "replace"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Replace token?"
        body="The current token stops working at once. Paste the new one into both Shortcuts."
        confirmLabel="Replace"
        onConfirm={create}
      />
      <Confirm
        open={confirm === "disconnect"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Disconnect Apple Health?"
        body="The token stops working and the Shortcuts can no longer reach Dusk. Data already received stays."
        confirmLabel="Disconnect"
        danger
        onConfirm={disconnect}
      />
    </div>
  );
}

function StatusItem({ icon, label, value }: { icon?: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-3 py-2">
      <dt className="flex items-center gap-1.5 text-[11px] text-muted">{icon}{label}</dt>
      <dd className="tnum mt-0.5 text-sm font-semibold text-ink">{value}</dd>
    </div>
  );
}
