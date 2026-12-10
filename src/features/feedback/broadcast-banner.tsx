"use client";
import * as React from "react";
import { motion } from "motion/react";
import { Megaphone, X } from "lucide-react";
import type { AppConfig } from "@/lib/admin/types";
import type { SignedIn } from "./use-signed-in-user";
import { KEYS, readLocal, writeLocal } from "./storage";

const REFRESH_MS = 5 * 60_000;

type Broadcast = Pick<AppConfig, "broadcast_message" | "broadcast_updated_at">;

/** app_config.broadcast_message, fetched on mount and on window focus (at most every 5 minutes). */
function useBroadcast(user: SignedIn): Broadcast | null {
  const [value, setValue] = React.useState<Broadcast | null>(null);
  React.useEffect(() => {
    let alive = true;
    let lastFetch = 0;
    const load = () => {
      if (Date.now() - lastFetch < REFRESH_MS) return;
      lastFetch = Date.now();
      void user.supabase
        .from("app_config")
        .select("broadcast_message, broadcast_updated_at")
        .eq("id", 1)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!alive) return;
          if (error) {
            lastFetch = 0; // try again on the next focus
            return;
          }
          setValue((data as Broadcast | null) ?? null);
        });
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      window.removeEventListener("focus", load);
    };
  }, [user]);
  return value;
}

/** Version key for the dismissal: the update time, or the text if the time is missing. */
const versionOf = (b: Broadcast) => b.broadcast_updated_at ?? `msg:${b.broadcast_message ?? ""}`;

export function BroadcastBanner({ user }: { user: SignedIn }) {
  const b = useBroadcast(user);
  const [dismissed, setDismissed] = React.useState<string | null>(() => (typeof window === "undefined" ? null : readLocal(KEYS.broadcastDismissed)));
  const message = b?.broadcast_message?.trim();
  if (!b || !message) return null;
  const version = versionOf(b);
  if (dismissed === version) return null;

  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-info/40 bg-elevated/95 p-3 pl-3.5 shadow-2xl backdrop-blur-xl"
    >
      <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-info" aria-hidden />
      <p className="min-w-0 flex-1 whitespace-pre-line text-sm text-ink">{message}</p>
      <button
        type="button"
        onClick={() => {
          writeLocal(KEYS.broadcastDismissed, version);
          setDismissed(version);
        }}
        className="-m-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink"
        aria-label="Dismiss announcement"
      >
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
