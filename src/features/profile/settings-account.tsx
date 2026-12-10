"use client";
import * as React from "react";
import Link from "next/link";
import { SignOutButton } from "@/features/data/sync-card";
import { Trash2 } from "lucide-react";
import { Button, Field, Input, Sheet, toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { clearOfflineCaches } from "@/lib/pwa/clear-caches";
import { deleteMyAccount } from "@/lib/supabase/account-actions";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useSyncStatus } from "@/lib/sync";

const CONFIRM_WORD = "DELETE";

export function accountSummary(): string {
  return isSupabaseConfigured() ? "Delete account" : "This device only";
}

/** Settings → Account: the danger zone (delete account and all cloud data). */
export function AccountSection() {
  const s = useSyncStatus();
  const signedIn = s.configured && !!s.userId;

  if (!signedIn) {
    return (
      <p className="text-sm text-muted">
        {s.configured && !s.authChecked ? (
          "Checking sign-in…"
        ) : (
          <>
            Not signed in — your data is only on this device; use{" "}
            <Link href="/profile/data" className="font-semibold text-peach underline-offset-2 hover:underline">
              Data &amp; backup
            </Link>{" "}
            to remove it.
          </>
        )}
      </p>
    );
  }

  return (
    <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/60 bg-bg/40 p-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">Signed in</p>
        <p className="truncate text-sm text-muted">{s.email ?? "Your account"}</p>
      </div>
      <SignOutButton s={s} />
    </div>
    <div className="rounded-xl border border-bad/40 bg-bad/5 p-4">
      <p className="text-sm font-semibold text-ink">Danger zone</p>
      <p className="mt-1 text-sm text-muted">
        Permanently deletes your account{s.email ? <> ({s.email})</> : null}, every workout, food log and body entry in the cloud, and
        everything Dusk stores in this browser. This cannot be undone. Export a backup first if you want to keep anything.
      </p>
      <DeleteAccountButton email={s.email} />
    </div>
    </div>
  );
}

function DeleteAccountButton({ email }: { email: string | null }) {
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const ok = typed.trim() === CONFIRM_WORD;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await deleteMyAccount();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // The server user is gone: drop the session locally only.
      await getBrowserSupabase()?.auth.signOut({ scope: "local" }).catch(() => {});
      await getDb().delete().catch(() => {});
      await clearOfflineCaches();
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {
        // storage blocked: nothing to clear
      }
      toast.info("Account deleted");
      window.location.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="danger"
        className="mt-3"
        onClick={() => {
          setTyped("");
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 className="h-4 w-4" /> Delete my account &amp; data
      </Button>
      <Sheet
        open={open}
        onOpenChange={(v) => !busy && setOpen(v)}
        title="Delete account and data"
        description={email ? `Signed in as ${email}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void run()} disabled={busy || !ok}>
              {busy ? "Deleting…" : "Delete forever"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted">
            Your account, all synced data in the cloud and all data in this browser (including progress photos) are deleted. You will be
            signed out. This cannot be undone.
          </p>
          <Field label={`Type ${CONFIRM_WORD} to confirm`}>
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-label={`Type ${CONFIRM_WORD} to confirm`}
            />
          </Field>
          {error && <p className="text-bad">{error}</p>}
        </div>
      </Sheet>
    </>
  );
}
