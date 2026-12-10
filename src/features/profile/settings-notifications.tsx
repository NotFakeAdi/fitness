"use client";
import * as React from "react";
import { BellOff, BellRing } from "lucide-react";
import { Badge, Button, toast } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { usesInhaler } from "@/lib/settings-health";
import { patchGroup } from "./save";
import { showTestNotification, useNotificationPermission, type NotifyState } from "./hooks";
import { SwitchRow } from "./settings-rows";

const PERMISSION_COPY: Record<NotifyState, { tone: "good" | "warn" | "bad" | "neutral"; label: string; body: string }> = {
  granted: { tone: "good", label: "Allowed", body: "" },
  default: { tone: "neutral", label: "Not asked yet", body: "" },
  denied: { tone: "bad", label: "Blocked", body: "Allow in browser site settings, then reload." },
  unsupported: { tone: "warn", label: "Not supported", body: "Alerts stay inside the app." },
};

export function NotificationsSection({ s }: { s: Settings }) {
  const [perm, request] = useNotificationPermission();
  const copy = PERMISSION_COPY[perm];
  const [testing, setTesting] = React.useState(false);

  const ask = async () => {
    const r = await request();
    if (r === "granted") toast.success("Notifications allowed");
    else if (r === "denied") toast.warning("Notifications blocked", { body: "You can change this in the browser's site settings." });
  };

  return (
    <div>
      <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            {perm === "granted" ? <BellRing className="h-4 w-4 text-good" aria-hidden /> : <BellOff className="h-4 w-4 text-muted" aria-hidden />}
            Browser permission
            <Badge tone={copy.tone}>{copy.label}</Badge>
          </div>
          {perm === "default" && s.notifications.restTimer && (
            <Button size="sm" variant="secondary" onClick={ask}>Allow notifications</Button>
          )}
          {perm === "granted" && (
            <Button
              size="sm"
              variant="ghost"
              disabled={testing}
              onClick={async () => {
                setTesting(true);
                try { await showTestNotification(); } catch (e) {
                  toast.error("Could not show a notification", { body: e instanceof Error ? e.message : String(e) });
                } finally { setTesting(false); }
              }}
            >
              Send a test
            </Button>
          )}
        </div>
        {copy.body && <p className="mt-1.5 text-xs text-muted">{copy.body}</p>}
      </div>

      <div className="mt-4 divide-y divide-line/50">
        <SwitchRow
          id="notify-rest"
          title="Rest timer alert"
          description="When a rest period ends"
          checked={s.notifications.restTimer}
          onChange={async (v) => {
            await patchGroup("notifications", { restTimer: v });
            if (v && perm === "default") await ask();
          }}
        />
        <SwitchRow
          id="notify-weigh"
          title="Weigh-in reminder"
          description="On days without a weigh-in"
          checked={s.notifications.weighInReminder}
          onChange={(v) => patchGroup("notifications", { weighInReminder: v })}
        />
        <SwitchRow
          id="uses-inhaler"
          title="I use a reliever inhaler"
          description="Adds it to the pre-workout check"
          checked={usesInhaler(s)}
          onChange={(v) => patchGroup("profile", { usesInhaler: v })}
        />
        {usesInhaler(s) && (
          <SwitchRow
            id="notify-inhaler"
            title="Inhaler reminder"
            description="Before each workout"
            checked={s.notifications.inhalerReminder}
            onChange={(v) => patchGroup("notifications", { inhalerReminder: v })}
          />
        )}
      </div>
      <p className="mt-3 text-xs text-muted">Only while the app is open</p>
    </div>
  );
}
