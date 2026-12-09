"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import { getSettings, updateSettings } from "@/lib/settings";
import type { Settings } from "@/lib/types";
import { toast } from "@/components/ui";

/**
 * Settings writes for the profile module.
 *
 * Nested objects (rest, goals, profile...) are replaced whole by updateSettings,
 * so every patch is built from the freshest stored row, and writes are queued
 * one after another. Two quick toggles can never overwrite each other.
 */
type Patch = Partial<Omit<Settings, "id">>;

let chain: Promise<unknown> = Promise.resolve();

let savedAt = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function saveSettings(build: (current: Settings) => Patch): Promise<void> {
  const run = chain.then(async () => {
    const current = await getSettings();
    await updateSettings(build(current));
    savedAt = Date.now();
    emit();
  });
  chain = run.catch(() => undefined);
  return run.catch((e: unknown) => {
    toast.error("Could not save", { body: e instanceof Error ? e.message : String(e) });
  });
}

/** Convenience: patch one nested group, e.g. patchGroup("rest", { autoStart: false }). */
export function patchGroup<K extends "profile" | "goals" | "nutritionTargets" | "rest" | "notifications" | "appearance" | "training">(
  key: K,
  patch: Partial<Settings[K]>,
) {
  return saveSettings((s) => ({ [key]: { ...s[key], ...patch } }) as Patch);
}

function useSavedAt() {
  return React.useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => savedAt,
    () => 0,
  );
}

/**
 * Small floating "Saved" pill that appears for a moment after each write.
 * Top centre on mobile (clear of inputs in bottom sheets), top right on desktop.
 */
export function SavedIndicator() {
  const at = useSavedAt();
  // Start "already shown" so a save made on another page doesn't flash here on mount.
  const [visibleFor, setVisibleFor] = React.useState(() => savedAt);
  React.useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => setVisibleFor(at), 1400);
    return () => clearTimeout(t);
  }, [at]);
  const show = at > 0 && visibleFor !== at;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[70] flex justify-center lg:left-auto lg:right-8 lg:top-6" aria-live="polite">
      <AnimatePresence>
        {show && (
          <motion.div
            key={at}
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex items-center gap-1.5 rounded-full border border-good/30 bg-elevated/95 px-3 py-1.5 text-xs font-semibold text-good shadow-xl backdrop-blur"
          >
            <Check className="h-3.5 w-3.5" aria-hidden />
            Saved
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
