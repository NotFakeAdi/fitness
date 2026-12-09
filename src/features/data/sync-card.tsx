"use client";
import * as React from "react";
import { CloudOff, KeyRound, LogOut, Mail, RefreshCw } from "lucide-react";
import { Badge, Button, Card, CardTitle, Field, Input, Segmented, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatDateTime } from "@/lib/time";
import {
  relativeTime, signInWithMagicLink, signInWithPassword, signOut, signUpWithPassword, supabaseHost, syncNow, useNow,
  useSyncStatus, type SyncState,
} from "@/lib/sync";

const STATE_BADGE: Record<SyncState, { label: string; tone: "good" | "warn" | "bad" | "info" | "neutral" }> = {
  "local-only": { label: "This device only", tone: "warn" },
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
        </div>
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
          <Button
            variant="ghost"
            onClick={async () => {
              try {
                await signOut();
                toast.info("Signed out", { body: "Your data stays on this device. New changes are no longer backed up." });
              } catch (e) {
                toast.error("Could not sign out", { body: e instanceof Error ? e.message : String(e) });
              }
            }}
          >
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      )}
    </Card>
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
