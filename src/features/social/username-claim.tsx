"use client";
import * as React from "react";
import { AtSign, Check, Loader2, Lock, X } from "lucide-react";
import { Button, Card, CardTitle, Confirm, Field, Input, Sheet, Skeleton, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  claimUsername, DISPLAY_NAME_MAX, lookupUsername, SocialError, USERNAME_MAX, validateDisplayName, validateUsername,
} from "@/lib/social";
import { bumpMyProfile, useDebounced, useMyProfile } from "./hooks";
import { ErrorMessage, GateMessage } from "./gate-message";

type Availability = { value: string; state: "available" | "taken" | "error" };

/** Debounced availability check for a valid username. */
function useAvailability(value: string, valid: boolean, myId: string | null) {
  const debounced = useDebounced(value, 400);
  const [result, setResult] = React.useState<Availability | null>(null);
  React.useEffect(() => {
    if (!valid || !debounced) return;
    let alive = true;
    lookupUsername(debounced).then(
      (p) => {
        if (alive) setResult({ value: debounced, state: p && p.id !== myId ? "taken" : "available" });
      },
      () => {
        if (alive) setResult({ value: debounced, state: "error" });
      },
    );
    return () => {
      alive = false;
    };
  }, [debounced, valid, myId]);
  if (!valid || !value) return null;
  if (result?.value !== value) return "checking" as const;
  return result.state;
}

/**
 * The username + display name form (no card chrome). Calls `onClaimed` with the
 * stored username after a successful claim.
 */
export function UsernameClaimForm({ myId, initialDisplayName = "", onClaimed }: {
  myId: string | null; initialDisplayName?: string; onClaimed?: (username: string) => void;
}) {
  const [raw, setRaw] = React.useState("");
  const [display, setDisplay] = React.useState(initialDisplayName);
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const check = validateUsername(raw);
  const disp = validateDisplayName(display);
  const avail = useAvailability(check.value, check.ok, myId);
  const canClaim = check.ok && disp.ok && avail !== "taken" && avail !== "checking" && !busy;

  async function doClaim() {
    setBusy(true);
    setError(null);
    try {
      const u = await claimUsername(check.value, display);
      toast.success(`You're @${u}`);
      bumpMyProfile();
      onClaimed?.(u);
    } catch (e) {
      const msg = e instanceof SocialError ? e.message : "Couldn't save your username.";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  const hint = !raw
    ? `3–${USERNAME_MAX} characters: letters, numbers, _ and .`
    : !check.ok
      ? check.reason
      : avail === "checking"
        ? "Checking…"
        : avail === "taken"
          ? "Taken. Try another."
          : avail === "error"
            ? "Couldn't check right now. You can still try."
            : "Available";

  const tone = !raw || avail === "checking" || avail === "error" ? "text-muted" : !check.ok || avail === "taken" ? "text-bad" : "text-good";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (canClaim) setConfirm(true);
      }}
    >
      <Field label="Username">
        <div className="relative">
          <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            value={raw}
            onChange={(e) => setRaw(e.target.value.replace(/\s/g, "").toLowerCase())}
            placeholder="yourname"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            spellCheck={false}
            maxLength={USERNAME_MAX + 1}
            className="pl-9 pr-9"
            aria-invalid={!!raw && (!check.ok || avail === "taken")}
            aria-describedby="username-hint"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2" aria-hidden>
            {avail === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
            {check.ok && avail === "available" && <Check className="h-4 w-4 text-good" />}
            {raw && (!check.ok || avail === "taken") && <X className="h-4 w-4 text-bad" />}
          </span>
        </div>
        <p id="username-hint" className={cn("mt-1.5 text-xs", tone)} aria-live="polite">{hint}</p>
      </Field>

      <Field label="Display name" hint="Optional">
        <Input
          value={display}
          onChange={(e) => setDisplay(e.target.value)}
          placeholder="What friends see"
          maxLength={DISPLAY_NAME_MAX + 5}
          autoComplete="nickname"
        />
        {!disp.ok && <p className="mt-1.5 text-xs text-bad">{disp.reason}</p>}
      </Field>

      <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2.5 text-sm text-ink">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
        <p><span className="font-semibold">Permanent.</span> Your username can&apos;t be changed later. Your display name can.</p>
      </div>

      {error && <p className="text-sm text-bad" role="alert">{error}</p>}

      <Button type="submit" size="lg" className="w-full" disabled={!canClaim}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {check.ok ? `Claim @${check.value}` : "Claim username"}
      </Button>

      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title={`Claim @${check.value}?`}
        body={<>This is permanent. You won&apos;t be able to change your username afterwards.</>}
        confirmLabel="Claim it"
        onConfirm={doClaim}
      />
    </form>
  );
}

/**
 * Card: "Choose your username". Shows the claimed username when there is one.
 * Handles signed-out / offline / not-configured states itself.
 */
export function UsernameClaim({ onClaimed, className, title = "Your username" }: {
  onClaimed?: (username: string) => void; className?: string; title?: string;
}) {
  const { gate, profile, initialLoading, error, reload } = useMyProfile();

  let body: React.ReactNode;
  if (gate !== "ready") body = <GateMessage gate={gate} what="Your username" />;
  else if (initialLoading) body = <Skeleton className="h-40" />;
  else if (error && !profile) body = <ErrorMessage error={error} onRetry={reload} />;
  else if (profile?.username) {
    body = (
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach/15 text-lg font-bold text-peach">
          {(profile.displayName ?? profile.username).slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{profile.displayName ?? `@${profile.username}`}</p>
          <p className="truncate text-sm text-muted">@{profile.username} · permanent</p>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <p className="mb-4 text-sm text-muted">Pick a username so friends can find you. You decide what each person sees.</p>
        <UsernameClaimForm
          myId={profile?.id ?? null}
          initialDisplayName={profile?.displayName ?? ""}
          onClaimed={onClaimed}
        />
      </>
    );
  }

  return (
    <Card className={className}>
      <CardTitle>{title}</CardTitle>
      {body}
    </Card>
  );
}

/** Same form in a bottom sheet (for a "Choose your username" prompt). */
export function UsernameClaimSheet({ open, onOpenChange, onClaimed }: {
  open: boolean; onOpenChange: (v: boolean) => void; onClaimed?: (username: string) => void;
}) {
  const { gate, profile, initialLoading } = useMyProfile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Choose your username" description="Friends find you by it. It can't be changed later.">
      {gate !== "ready" ? (
        <GateMessage gate={gate} what="Your username" />
      ) : initialLoading ? (
        <Skeleton className="h-40" />
      ) : profile?.username ? (
        <p className="text-sm text-muted">You&apos;re already <span className="font-semibold text-ink">@{profile.username}</span>.</p>
      ) : (
        <UsernameClaimForm
          myId={profile?.id ?? null}
          initialDisplayName={profile?.displayName ?? ""}
          onClaimed={(u) => {
            onClaimed?.(u);
            onOpenChange(false);
          }}
        />
      )}
    </Sheet>
  );
}
