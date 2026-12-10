"use client";
import * as React from "react";
import { motion } from "motion/react";
import { Download, Share, X } from "lucide-react";
import { KEYS, isStandalone, readLocal, writeLocal } from "./storage";

const SNOOZE_MS = 30 * 24 * 60 * 60_000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Chrome can fire beforeinstallprompt before React mounts, so it is captured as soon as this module loads.
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

function useDeferredPrompt() {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => deferred,
    () => null,
  );
}

/** iOS Safari (not Chrome/Firefox/Edge on iOS, which can't add to the home screen the same way). */
function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
}

function snoozed(): boolean {
  const at = Number(readLocal(KEYS.installDismissedAt));
  return Number.isFinite(at) && at > 0 && Date.now() - at < SNOOZE_MS;
}

type Mode = "prompt" | "ios" | null;

const noopSubscribe = () => () => {};

/** Install hint: Chrome/Android uses the native prompt; iOS Safari gets "Share → Add to Home Screen". */
export function InstallPrompt() {
  const evt = useDeferredPrompt();
  // Browser-only checks run only on the client, so the server render and hydration match.
  const client = React.useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [dismissed, setDismissed] = React.useState(false);

  const hidden = !client || dismissed || isStandalone() || snoozed();
  const mode: Mode = hidden ? null : evt ? "prompt" : isIosSafari() ? "ios" : null;
  if (!mode) return null;

  const dismiss = () => {
    writeLocal(KEYS.installDismissedAt, String(Date.now()));
    setDismissed(true);
  };

  const install = async () => {
    if (!evt) return;
    await evt.prompt();
    const choice = await evt.userChoice.catch(() => null);
    deferred = null;
    emit();
    if (choice?.outcome !== "accepted") dismiss();
  };

  return (
    <motion.div
      role="dialog"
      aria-label="Install Dusk"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-peach/40 bg-elevated/95 p-3 pl-3.5 shadow-2xl backdrop-blur-xl"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-rose to-plum text-sm font-black text-peach" aria-hidden>D</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">Install Dusk</p>
        {mode === "prompt" ? (
          <p className="mt-0.5 text-xs text-muted">Opens full screen from your home screen and works offline.</p>
        ) : (
          <p className="mt-0.5 text-xs text-muted">
            Tap <Share className="inline h-3.5 w-3.5 -translate-y-px text-ink" aria-label="Share" /> Share, then <span className="font-semibold text-ink">Add to Home Screen</span>.
          </p>
        )}
        {mode === "prompt" && (
          <button
            type="button"
            onClick={() => void install()}
            className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-lg bg-peach px-3 text-sm font-semibold text-bg transition-colors hover:brightness-110"
          >
            <Download className="h-4 w-4" aria-hidden /> Install
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        className="-m-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink"
        aria-label="Not now"
      >
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
