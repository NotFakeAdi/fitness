"use client";
import * as React from "react";
import { Button, Card, CardTitle, Field, Switch, Textarea, toast } from "@/components/ui";
import { setAllowSignups, setBroadcast } from "@/lib/admin/actions";
import { BROADCAST_MAX_CHARS } from "@/lib/admin/filters";
import type { AppConfig } from "@/lib/admin/types";
import { When } from "./format";

export function GlobalControls({ config }: { config: AppConfig }) {
  // Optimistic: flips at once, rolls back if the server refuses.
  const [allow, setAllow] = React.useState(config.allow_signups);
  const [savingSignups, startSignups] = React.useTransition();

  const [current, setCurrent] = React.useState({ message: config.broadcast_message, updatedAt: config.broadcast_updated_at });
  const [draft, setDraft] = React.useState(config.broadcast_message ?? "");
  const [savingBroadcast, startBroadcast] = React.useTransition();

  const toggleSignups = (paused: boolean) => {
    const next = !paused;
    const prev = allow;
    setAllow(next);
    startSignups(async () => {
      const res = await setAllowSignups(next);
      if (res.ok) toast.success(next ? "Sign-ups resumed" : "Sign-ups paused");
      else {
        setAllow(prev);
        toast.error("Could not change sign-ups", { body: res.error });
      }
    });
  };

  const saveBroadcast = (value: string | null) => {
    startBroadcast(async () => {
      const res = await setBroadcast(value);
      if (!res.ok) {
        toast.error("Could not save the broadcast", { body: res.error });
        return;
      }
      const msg = res.data?.message ?? null;
      setCurrent({ message: msg, updatedAt: res.data?.updatedAt ?? null });
      setDraft(msg ?? "");
      toast.success(msg ? "Broadcast saved" : "Broadcast cleared");
    });
  };

  const trimmed = draft.trim();
  const tooLong = trimmed.length > BROADCAST_MAX_CHARS;
  const unchanged = trimmed === (current.message ?? "");

  return (
    <Card data-testid="admin-controls">
      <CardTitle>Global controls</CardTitle>
      <div className="flex items-start justify-between gap-4 rounded-xl border border-line/60 bg-bg/40 p-3">
        <div className="min-w-0">
          <label htmlFor="pause-signups" className="font-semibold text-ink">Pause sign-ups</label>
          <p className="mt-0.5 text-sm text-muted">{allow ? "New people can create an account." : "New accounts are blocked. Existing users can still sign in."}</p>
        </div>
        <Switch id="pause-signups" label="Pause sign-ups" checked={!allow} onCheckedChange={toggleSignups} />
      </div>
      {savingSignups && <p className="sr-only" aria-live="polite">Saving</p>}

      <div className="mt-4">
        <Field label="Broadcast message" hint={<span className={tooLong ? "text-bad" : undefined}>{trimmed.length}/{BROADCAST_MAX_CHARS}</span>}>
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={BROADCAST_MAX_CHARS + 50}
            placeholder="Shown as a banner to every signed-in user"
          />
        </Field>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">
            {current.message ? (
              <>
                Live since <When iso={current.updatedAt} empty="unknown" />
              </>
            ) : (
              "No broadcast is live."
            )}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" disabled={savingBroadcast || !current.message} onClick={() => saveBroadcast(null)}>
              Clear
            </Button>
            <Button size="sm" disabled={savingBroadcast || tooLong || unchanged} onClick={() => saveBroadcast(trimmed || null)}>
              {savingBroadcast ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
