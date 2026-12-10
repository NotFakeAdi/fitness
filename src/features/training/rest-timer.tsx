"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, SkipForward, Timer } from "lucide-react";
import { repo } from "@/lib/repo";
import { useSettings } from "@/lib/settings";
import { formatDuration } from "@/lib/time";
import type { WorkoutSession } from "@/lib/types";
import { adjustRest, restRemaining } from "@/lib/training/clock";
import { cn } from "@/lib/cn";
import { restFeedbackPrefs } from "@/lib/training/prefs";
import { useNow } from "./hooks";
import { primeAudio, restDoneFeedback } from "./timer-feedback";

export function RestRing({ remaining, total, size = 56, stroke = 5, className }: { remaining: number; total: number; size?: number; stroke?: number; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn("-rotate-90", className)} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={remaining > 0 ? "var(--peach)" : "var(--good)"}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - frac)}
        style={{ transition: "stroke-dashoffset 300ms linear, stroke 300ms" }}
      />
    </svg>
  );
}

/** Rest timer dock for the logger. Timestamp-based; survives reloads. */
export function RestTimerDock({ session }: { session: WorkoutSession }) {
  const settings = useSettings();
  const t = session.restTimer;
  const now = useNow(250, !!t);
  const remaining = restRemaining(t, now);
  const fired = React.useRef<string | null>(null);
  const key = t ? `${t.setId}:${t.startedAt}` : null;

  React.useEffect(() => {
    if (!t || !key || remaining > 0 || fired.current === key) return;
    fired.current = key;
    // Only alert if the end happened just now (not when reopening long after).
    const endedAgo = Date.now() - (new Date(t.startedAt).getTime() + t.durationSec * 1000);
    if (endedAgo > 5000) return;
    if (settings) restDoneFeedback(restFeedbackPrefs(settings));
  }, [remaining, key, t, settings]);

  // Clear a finished timer after a short "rest over" moment.
  React.useEffect(() => {
    if (!t || remaining > 0) return;
    const endAt = new Date(t.startedAt).getTime() + t.durationSec * 1000;
    const wait = Math.max(0, endAt + 12_000 - Date.now());
    const id = setTimeout(() => void repo.update("sessions", session.id, { restTimer: null }), wait);
    return () => clearTimeout(id);
  }, [t, remaining, session.id]);

  // Every tap on the dock is a user gesture: use it to unlock audio for the chime at 0:00.
  const set = (patch: Partial<WorkoutSession>) => {
    primeAudio();
    return repo.update("sessions", session.id, patch);
  };
  // Quick repeated taps land before the database round-trip re-renders: chain from the last value
  // written here, not from the (possibly stale) prop, so every tap counts.
  const latest = React.useRef(t);
  React.useEffect(() => {
    latest.current = t;
  }, [t]);
  const bump = (deltaSec: number) => {
    if (!latest.current) return;
    latest.current = adjustRest(latest.current, deltaSec, Date.now());
    void set({ restTimer: latest.current });
  };

  return (
    <AnimatePresence>
      {t && (
        <motion.div
          key="rest"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
          className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:left-64"
          role="timer"
          aria-live="off"
        >
          <div className={cn("mx-auto flex max-w-xl items-center gap-3 rounded-2xl border bg-elevated/95 p-2.5 shadow-2xl backdrop-blur-xl", remaining > 0 ? "border-line" : "border-good/50")}>
            <div className="relative grid shrink-0 place-items-center">
              <RestRing remaining={remaining} total={t.durationSec} />
              <Timer className={cn("absolute h-5 w-5", remaining > 0 ? "text-peach" : "text-good")} aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{remaining > 0 ? "Rest" : "Rest over"}</div>
              <div className={cn("tnum text-4xl font-bold leading-tight", "text-good")} aria-label={`Rest remaining ${Math.ceil(remaining)} seconds`}>
                {remaining > 0 ? formatDuration(Math.ceil(remaining) * 1000) : "Go"}
              </div>
            </div>
            <button
              className="tnum flex h-11 min-w-11 items-center justify-center gap-0.5 rounded-xl border border-line px-2 text-sm font-semibold text-ink active:scale-95"
              onClick={() => bump(-15)}
              aria-label="15 seconds less rest"
            >
              <Minus className="h-3 w-3" />15
            </button>
            <button
              className="tnum flex h-11 min-w-11 items-center justify-center gap-0.5 rounded-xl border border-line px-2 text-sm font-semibold text-ink active:scale-95"
              onClick={() => bump(15)}
              aria-label="15 seconds more rest"
            >
              <Plus className="h-3 w-3" />15
            </button>
            <button
              className="flex h-11 items-center gap-1.5 rounded-xl bg-peach px-3 text-sm font-semibold text-bg active:scale-95"
              onClick={() => void set({ restTimer: null })}
              aria-label={remaining > 0 ? "Skip rest" : "Dismiss rest timer"}
            >
              <SkipForward className="h-4 w-4" />
              {remaining > 0 ? "Skip" : "Done"}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
