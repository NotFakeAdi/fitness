"use client";
import * as React from "react";
import { Loader2, Search, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { Badge, Button, Card, CardTitle, Confirm, EmptyState, Input, Skeleton, Switch, toast } from "@/components/ui";
import {
  DEFAULT_SCOPES, listMyShares, lookupUsername, normalizeUsername, removeShare, SCOPE_HINT, SCOPE_LABEL, SHARE_SCOPES,
  shareWith, SocialError, toggleScope, updateShare, validateUsername,
  type OutgoingShare, type PublicProfile, type ShareScope, type ShareScopes,
} from "@/lib/social";
import { useMyProfile, useRemote } from "./hooks";
import { ErrorMessage, GateMessage } from "./gate-message";
import { UsernameClaimForm } from "./username-claim";

const msgOf = (e: unknown, fallback: string) => (e instanceof SocialError ? e.message : fallback);

function ScopeToggles({ scopes, onChange, disabled, idPrefix }: {
  scopes: ShareScopes; onChange: (k: ShareScope, on: boolean) => void; disabled?: boolean; idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {SHARE_SCOPES.map((k) => {
        const id = `${idPrefix}-${k}`;
        return (
          <label
            key={k}
            htmlFor={id}
            className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-line/60 bg-bg/40 px-3 py-2"
            title={SCOPE_HINT[k]}
          >
            <span className="text-sm font-medium text-ink">{SCOPE_LABEL[k]}</span>
            <span className={disabled ? "pointer-events-none opacity-50" : undefined}>
              <Switch id={id} checked={scopes[k]} onCheckedChange={(v) => onChange(k, v)} label={`${SCOPE_LABEL[k]}: ${SCOPE_HINT[k]}`} />
            </span>
          </label>
        );
      })}
    </div>
  );
}

function ShareRow({ share, onRemoved }: { share: OutgoingShare; onRemoved: () => void }) {
  const [scopes, setScopes] = React.useState(share.scopes);
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);

  async function change(k: ShareScope, on: boolean) {
    const prev = scopes;
    const next = toggleScope(scopes, k, on);
    setScopes(next);
    setBusy(true);
    try {
      await updateShare(share.id, next);
    } catch (e) {
      setScopes(prev);
      toast.error(msgOf(e, "Couldn't update sharing."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    try {
      await removeShare(share.id);
      toast.success(`Stopped sharing with @${share.username}`);
      onRemoved();
    } catch (e) {
      toast.error(msgOf(e, "Couldn't remove."));
    }
  }

  return (
    <li className="rounded-2xl border border-line/40 bg-elevated/40 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{share.displayName ?? `@${share.username}`}</p>
          <p className="truncate text-xs text-muted">@{share.username}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={() => setConfirm(true)} aria-label={`Stop sharing with @${share.username}`}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <ScopeToggles scopes={scopes} onChange={change} disabled={busy} idPrefix={`share-${share.id}`} />
      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title={`Stop sharing with @${share.username}?`}
        body="They won't see anything of yours any more. You can share again later."
        confirmLabel="Stop sharing"
        danger
        onConfirm={remove}
      />
    </li>
  );
}

function AddPerson({ myUsername, onAdded }: { myUsername: string; onAdded: () => void }) {
  const [raw, setRaw] = React.useState("");
  const [found, setFound] = React.useState<PublicProfile | null>(null);
  const [scopes, setScopes] = React.useState<ShareScopes>(DEFAULT_SCOPES);
  const [busy, setBusy] = React.useState<"find" | "share" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    const u = normalizeUsername(raw);
    const v = validateUsername(u);
    setError(null);
    setFound(null);
    if (!u) return;
    if (u === myUsername) return setError("That's you.");
    if (!v.ok && !v.reason.includes("reserved")) return setError(v.reason);
    setBusy("find");
    try {
      const p = await lookupUsername(u);
      if (!p) setError(`No one has the username @${u}.`);
      else {
        setFound(p);
        setScopes(DEFAULT_SCOPES);
      }
    } catch (err) {
      setError(msgOf(err, "Couldn't look that up."));
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    if (!found) return;
    setBusy("share");
    try {
      await shareWith(found.username, scopes);
      toast.success(`Sharing with @${found.username}`);
      setFound(null);
      setRaw("");
      onAdded();
    } catch (err) {
      setError(msgOf(err, "Couldn't share."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={find} className="flex gap-2">
        <Input
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setFound(null);
            setError(null);
          }}
          placeholder="@username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Username to share with"
        />
        <Button type="submit" variant="secondary" disabled={!raw.trim() || busy !== null} aria-label="Find">
          {busy === "find" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          <span className="max-[380px]:sr-only">Find</span>
        </Button>
      </form>
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      {found && (
        <div className="space-y-3 rounded-2xl border border-peach/30 bg-peach/5 p-3">
          <div>
            <p className="font-semibold text-ink">Share with {found.displayName ?? `@${found.username}`}?</p>
            <p className="text-xs text-muted">@{found.username} will see only what&apos;s switched on. Change it any time.</p>
          </div>
          <ScopeToggles scopes={scopes} onChange={(k, on) => setScopes((s) => toggleScope(s, k, on))} idPrefix="add" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFound(null)}>Cancel</Button>
            <Button onClick={share} disabled={busy !== null}>
              {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Share
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const PRIVACY = "They never see your email, check-ins, health notes, settings or progress photos. Only what you switch on below.";

/** Profile → Sharing: who can see my training, with per-person scopes. */
export function SharingSettings({ className }: { className?: string }) {
  const { gate, profile, initialLoading, error, reload } = useMyProfile();
  const ready = gate === "ready" && !!profile?.username;
  const shares = useRemote<OutgoingShare[]>(ready ? `shares:${profile?.id}` : null, listMyShares);
  const list = shares.data ?? [];

  let body: React.ReactNode;
  if (gate !== "ready") body = <GateMessage gate={gate} what="Sharing" />;
  else if (initialLoading) body = <Skeleton className="h-32" />;
  else if (error && !profile) body = <ErrorMessage error={error} onRetry={reload} />;
  else if (!profile?.username) {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-muted">Choose a username first. People you share with see it instead of your email.</p>
        <UsernameClaimForm myId={profile?.id ?? null} initialDisplayName={profile?.displayName ?? ""} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-5">
        <p className="flex items-center gap-2 text-sm text-muted">
          You are <Badge tone="accent">@{profile.username}</Badge>
        </p>
        {shares.initialLoading ? (
          <Skeleton className="h-28" />
        ) : shares.error && !shares.data ? (
          <ErrorMessage error={shares.error} onRetry={shares.reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" />}
            title="Private: no one sees your training"
            body={<>Share with a friend or coach by username. {PRIVACY}</>}
          />
        ) : (
          <>
            <ul className="space-y-3">
              {list.map((s) => (
                <ShareRow key={s.id} share={s} onRemoved={shares.reload} />
              ))}
            </ul>
            <p className="flex items-start gap-2 text-xs text-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {PRIVACY}
            </p>
          </>
        )}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Users className="h-4 w-4 text-muted" aria-hidden />Add someone</p>
          <AddPerson myUsername={profile.username} onAdded={shares.reload} />
        </div>
      </div>
    );
  }

  return (
    <Card className={className}>
      <CardTitle>Sharing</CardTitle>
      {body}
    </Card>
  );
}
