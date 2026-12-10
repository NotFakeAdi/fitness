"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, CloudOff, LogIn, LogOut, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardTitle, Sheet, buttonClass, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { clearOfflineCaches } from "@/lib/pwa/clear-caches";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatDateTime } from "@/lib/time";
import {
  isSyncConfigured, relativeTime, signOut, supabaseHost, syncNow, useNow, useSyncStatus, type SyncState, type SyncStatus,
} from "@/lib/sync";

const STATE_BADGE: Record<SyncState, { label: string; tone: "good" | "warn" | "bad" | "info" | "neutral" }> = {
  "local-only": { label: "This device only", tone: "warn" },
  "needs-decision": { label: "Needs your choice", tone: "warn" },
  offline: { label: "Offline", tone: "neutral" },
  syncing: { label: "Syncing", tone: "info" },
  synced: { label: "Synced", tone: "good" },
  error: { label: "Sync error", tone: "bad" },
  conflicts: { label: "Needs your choice", tone: "warn" },
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/50 py-2 text-sm last:border-0">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 text-right text-ink">{children}</span>
    </div>
  );
}

export function SyncCard() {
  const s = useSyncStatus();
  const now = useNow(30_000);
  const settings = useSettings();
  const tz = settings?.timezone ?? DEFAULT_TZ;
  const badge = STATE_BADGE[s.state];
  const signedIn = s.configured && !!s.userId;

  return (
    <Card>
      <CardTitle action={<Badge tone={badge.tone}>{badge.label}</Badge>}>Cloud sync</CardTitle>

      {s.state === "local-only" && (
        <div className="mb-4 flex gap-3 rounded-xl border border-warn/30 bg-warn/10 p-3 text-sm text-ink">
          <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
          <div>
            <p className="font-semibold">Not backed up</p>
            <p className="mt-0.5 text-muted">
              {s.configured ? "Sign in to sync, or export a backup." : "Export a backup now and then."}
            </p>
          </div>
        </div>
      )}

      {signedIn && (
        <div className="mb-2">
          <Row label="Account">{s.email ?? "Signed in"} · Google</Row>
          <Row label="Cloud">{supabaseHost()}</Row>
          <Row label="Pending">
            <span className="tnum">{s.pending}</span> {s.pending === 1 ? "change" : "changes"}
          </Row>
          <Row label="Last synced">
            {s.lastSyncedAt ? (
              <span title={formatDateTime(s.lastSyncedAt, tz)}>
                {relativeTime(s.lastSyncedAt, now)} · {formatDateTime(s.lastSyncedAt, tz)}
              </span>
            ) : (
              "Not yet"
            )}
          </Row>
          {s.lastError && (
            <Row label="Last error">
              <span className="break-words text-bad">{s.lastError}</span>
            </Row>
          )}
          {!s.online && <Row label="Network">Offline · changes queued</Row>}
          {s.state === "needs-decision" && (
            <Row label="Status">
              <a href="#first-sync" className="text-warn underline-offset-2 hover:underline">
                Paused · choose below
              </a>
            </Row>
          )}
          {s.held > 0 && (
            <Row label="Kept for another account">
              <span className="tnum">{s.held}</span> {s.held === 1 ? "change" : "changes"} for {s.heldAccounts.join(", ")}. Uploads when
              that account signs in.
            </Row>
          )}
        </div>
      )}

      {s.configured && !s.userId && s.authChecked && s.pending > 0 && (
        <p className="mb-3 text-sm text-muted">
          <span className="tnum text-ink">{s.pending}</span> {s.pending === 1 ? "change is" : "changes are"} waiting on this device
          {s.held > 0 ? <> ({s.held} belong to {s.heldAccounts.join(", ")})</> : null}. Each uploads only to its own account.
        </p>
      )}

      {!s.configured && <SetupInstructions />}
      {s.configured && !s.userId && s.authChecked && <SignInLink />}
      {s.configured && !s.authChecked && <p className="text-sm text-muted">Checking sign-in…</p>}

      {signedIn && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            onClick={async () => {
              await syncNow("manual", { force: true });
            }}
            disabled={s.running || !s.online}
          >
            <RefreshCw className={cn("h-4 w-4", s.running && "animate-spin")} />
            {s.running ? "Syncing…" : "Sync now"}
          </Button>
          <SignOutButton s={s} />
        </div>
      )}
    </Card>
  );
}

/**
 * Sign out with an explicit choice about the data on this device. Default:
 * keep it. Removing clears synced data, pending changes and sync state, then
 * reloads so first-run reference data is seeded again.
 */
export function SignOutButton({ s }: { s: SyncStatus }) {
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<"keep" | "remove">("keep");
  const [includePhotos, setIncludePhotos] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const remove = mode === "remove";
  const ownPending = Math.max(0, s.pending - s.held - s.localWaiting);

  async function run() {
    setBusy(true);
    try {
      await signOut({ removeLocalData: remove, includePhotos: remove && includePhotos });
      // Offline page copies from this session must not be shown to the next person.
      await clearOfflineCaches();
      setOpen(false);
      if (isSyncConfigured()) {
        // Accounts are required when Supabase is set up: back to sign-in. A full
        // navigation also re-runs first-run setup after removing local data.
        window.location.replace("/login");
      } else if (remove) {
        toast.info("Signed out", { body: "This account's data was removed from this device." });
        // Re-run first-run setup (default settings, programme, exercise library).
        window.location.reload();
      } else {
        toast.info("Signed out", { body: "Your data stays on this device. New changes are no longer backed up." });
      }
    } catch (e) {
      toast.error("Could not sign out", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const option = (value: "keep" | "remove", title: string, body: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === value}
      onClick={() => setMode(value)}
      className={cn(
        "w-full rounded-xl border p-3 text-left text-sm transition-colors",
        mode === value ? "border-peach/60 bg-peach/10" : "border-line/70 bg-bg/40 hover:bg-white/5",
      )}
    >
      <span className="block font-semibold text-ink">{title}</span>
      <span className="mt-0.5 block text-muted">{body}</span>
    </button>
  );

  return (
    <>
      <Button
        variant="ghost"
        onClick={() => {
          setMode("keep");
          setIncludePhotos(false);
          setOpen(true);
        }}
      >
        <LogOut className="h-4 w-4" /> Sign out
      </Button>
      <Sheet
        open={open}
        onOpenChange={(v) => !busy && setOpen(v)}
        title="Sign out"
        description={s.email ? `Signed in as ${s.email}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant={remove ? "danger" : "primary"} onClick={() => void run()} disabled={busy}>
              {busy ? "Signing out…" : remove ? "Sign out and remove" : "Sign out"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div role="radiogroup" aria-label="Data on this device" className="space-y-2">
            {option(
              "keep",
              "Keep data on this device",
              "Works offline. Unsynced changes upload when this account signs in again.",
            )}
            {option(
              "remove",
              "Remove this account's data from this device",
              "Deletes it from this browser, pending changes included. The cloud copy is kept.",
            )}
          </div>
          {remove && (
            <>
              {ownPending > 0 && (
                <p className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-ink">
                  <span className="tnum font-semibold">{ownPending}</span> {ownPending === 1 ? "change has" : "changes have"} not uploaded yet
                  {s.online ? " (one last upload is tried first)" : " and you are offline"}. Anything not uploaded is lost.
                </p>
              )}
              {s.held + s.localWaiting > 0 && (
                <p className="text-sm text-warn">
                  Also deletes {s.held + s.localWaiting} queued {s.held + s.localWaiting === 1 ? "change" : "changes"} from another account or
                  signed-out use.
                </p>
              )}
              <label className="flex items-start gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-peach"
                  checked={includePhotos}
                  onChange={(e) => setIncludePhotos(e.target.checked)}
                />
                <span>
                  Also delete progress photos. They never sync, so this is their only copy.
                </span>
              </label>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}

function SetupInstructions() {
  return (
    <div className="space-y-3 text-sm text-muted">
      <p>Cloud sync is not set up in this build.</p>
      <details className="group rounded-xl border border-line/60 bg-bg/40 px-3 py-2">
        <summary className="flex min-h-10 cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden justify-between font-semibold text-ink">
          Setup steps
          <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
        </summary>
      <ol className="mt-1 list-decimal space-y-1.5 pb-2 pl-5">
        <li>Create a free project at supabase.com.</li>
        <li>
          In the SQL editor, run every file in <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">supabase/migrations/</code>{" "}
          in order, starting with <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">0001_init.sql</code> (or <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">supabase db push</code>).
        </li>
        <li>
          Copy the project URL and anon key into <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">.env.local</code> as{" "}
          <code className="text-xs text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-xs text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </li>
        <li>Add this site&apos;s URL under Authentication → URL configuration, then rebuild / restart the app.</li>
        <li>Full guide: docs/SYNC.md.</li>
      </ol>
      </details>
    </div>
  );
}

/** Signed out while Supabase is set up: sign-in happens on /login (Google). */
function SignInLink() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Sign in to sync across devices.</p>
      <Link
        href="/login?next=/profile/data"
        className={buttonClass("primary")}
      >
        <LogIn className="h-4 w-4" /> Sign in with Google
      </Link>
    </div>
  );
}
