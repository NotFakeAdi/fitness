"use client";
import * as React from "react";
import { CloudOff, KeyRound, LogOut, Mail, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardTitle, Field, Input, Segmented, Sheet, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatDateTime } from "@/lib/time";
import {
  relativeTime, signInWithMagicLink, signInWithPassword, signOut, signUpWithPassword, supabaseHost, syncNow, useNow,
  useSyncStatus, type SyncState, type SyncStatus,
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
            <p className="font-semibold">Your data is on this device only. It is not backed up.</p>
            <p className="mt-0.5 text-muted">
              Clearing site data, uninstalling the browser or losing the phone loses it.{" "}
              {s.configured ? "Sign in below to sync it to your cloud database," : "Set up sync below,"} and export a backup file now and then.
            </p>
          </div>
        </div>
      )}

      {signedIn && (
        <div className="mb-2">
          <Row label="Account">{s.email ?? "Signed in"}</Row>
          <Row label="Cloud">{supabaseHost()}</Row>
          <Row label="Waiting to upload">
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
          {!s.online && <Row label="Network">Offline. Changes are saved here and upload when you reconnect.</Row>}
          {s.state === "needs-decision" && (
            <Row label="Status">
              <a href="#first-sync" className="text-warn underline-offset-2 hover:underline">
                Paused until you choose how to combine this device and the cloud
              </a>
            </Row>
          )}
          {s.held > 0 && (
            <Row label="Kept for another account">
              <span className="tnum">{s.held}</span> {s.held === 1 ? "change" : "changes"} for {s.heldAccounts.join(", ")}. Never uploaded
              here; they upload when that account signs in on this device.
            </Row>
          )}
        </div>
      )}

      {s.configured && !s.userId && s.authChecked && s.pending > 0 && (
        <p className="mb-3 text-sm text-muted">
          <span className="tnum text-ink">{s.pending}</span> {s.pending === 1 ? "change is" : "changes are"} waiting on this device
          {s.held > 0 ? <> ({s.held} belong to {s.heldAccounts.join(", ")})</> : null}. Changes upload only to the account they were made
          under; changes made while signed out are added to an account only with your OK.
        </p>
      )}

      {!s.configured && <SetupInstructions />}
      {s.configured && !s.userId && s.authChecked && <AuthForm />}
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
function SignOutButton({ s }: { s: SyncStatus }) {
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
      setOpen(false);
      if (remove) {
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
              "Everything stays and the app keeps working offline. Changes that have not uploaded yet stay queued for this account and upload the next time it signs in here; they are never sent to a different account.",
            )}
            {option(
              "remove",
              "Remove this account's data from this device",
              "Workouts, food, body data, settings and pending changes are deleted from this browser. The cloud copy is not touched. Default settings and the exercise library are set up again.",
            )}
          </div>
          {remove && (
            <>
              {ownPending > 0 && (
                <p className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-ink">
                  <span className="tnum font-semibold">{ownPending}</span> {ownPending === 1 ? "change has" : "changes have"} not uploaded yet
                  {s.online ? " (one last upload is tried first)" : " and you are offline"}. Anything that still has not uploaded is lost.
                </p>
              )}
              {s.held + s.localWaiting > 0 && (
                <p className="text-sm text-warn">
                  This also deletes {s.held + s.localWaiting} queued {s.held + s.localWaiting === 1 ? "change" : "changes"} that belong to another
                  account or were made while signed out.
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
                  Also delete progress photos. They are never synced, so this is their only copy unless you exported a backup with photos.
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
      <p>
        Cloud sync is <span className="font-semibold text-ink">not set up</span> in this build. It is optional and free: you bring your own
        Supabase project, and only you can read your rows.
      </p>
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>Create a free project at supabase.com.</li>
        <li>
          In the SQL editor, run <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">supabase/migrations/0001_init.sql</code>{" "}
          (or <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">supabase db push</code>).
        </li>
        <li>
          Copy the project URL and anon key into <code className="rounded bg-bg/70 px-1 py-0.5 text-xs text-peach">.env.local</code> as{" "}
          <code className="text-xs text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-xs text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </li>
        <li>Add this site&apos;s URL under Authentication → URL configuration, then rebuild / restart the app.</li>
      </ol>
      <p>Full guide: docs/SYNC.md. Until then, use the backup export below.</p>
    </div>
  );
}

function AuthForm() {
  const [mode, setMode] = React.useState<"link" | "password">("link");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!emailOk) return;
        if (mode === "link") {
          void run(async () => {
            await signInWithMagicLink(email.trim());
            setSent(true);
          });
        } else {
          void run(() => signInWithPassword(email.trim(), password));
        }
      }}
    >
      <p className="text-sm text-muted">Sign in to back this device up to your Supabase project and sync it with your other devices.</p>
      <Segmented
        size="sm"
        value={mode}
        onChange={(v) => {
          setMode(v);
          setError(null);
          setSent(false);
        }}
        options={[
          { value: "link", label: "Email link" },
          { value: "password", label: "Password" },
        ]}
      />
      <Field label="Email">
        <Input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </Field>
      {mode === "password" && (
        <Field label="Password">
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      )}
      {error && <p className="text-sm text-bad">{error}</p>}
      {sent && mode === "link" && <p className="text-sm text-good">Check your inbox and open the link on this device to finish signing in.</p>}
      <div className="flex flex-wrap gap-2">
        {mode === "link" ? (
          <Button type="submit" disabled={busy || !emailOk}>
            <Mail className="h-4 w-4" /> {busy ? "Sending…" : sent ? "Send again" : "Email me a sign-in link"}
          </Button>
        ) : (
          <>
            <Button type="submit" disabled={busy || !emailOk || password.length < 6}>
              <KeyRound className="h-4 w-4" /> {busy ? "Signing in…" : "Sign in"}
            </Button>
            <Button
              variant="outline"
              disabled={busy || !emailOk || password.length < 6}
              onClick={() =>
                void run(async () => {
                  const needsConfirm = await signUpWithPassword(email.trim(), password);
                  if (needsConfirm) toast.info("Confirm your email", { body: "Open the link we sent, then sign in here." });
                })
              }
            >
              Create account
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
