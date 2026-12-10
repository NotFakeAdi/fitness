"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";

type Tone = "success" | "error" | "info" | "warning";
interface T { id: number; title: string; body?: string; tone: Tone; action?: { label: string; onClick: () => void } }

let items: T[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(tone: Tone, title: string, opts?: { body?: string; action?: T["action"]; duration?: number }) {
  const id = nextId++;
  items = [...items, { id, title, tone, body: opts?.body, action: opts?.action }].slice(-4);
  emit();
  // Toasts with an action (Undo, Reload…) stay at least 8 s so there is time to use it.
  const duration = opts?.action ? Math.max(opts.duration ?? 8000, 8000) : (opts?.duration ?? 3200);
  setTimeout(() => dismiss(id), duration);
  return id;
}
function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** toast.success("Saved"), toast.error("..."), toast.info("...", { action: { label: "Undo", onClick } }) */
export const toast = {
  success: (title: string, opts?: Parameters<typeof push>[2]) => push("success", title, opts),
  error: (title: string, opts?: Parameters<typeof push>[2]) => push("error", title, opts),
  info: (title: string, opts?: Parameters<typeof push>[2]) => push("info", title, opts),
  warning: (title: string, opts?: Parameters<typeof push>[2]) => push("warning", title, opts),
  dismiss,
};

const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
const tones = { success: "text-good", error: "text-bad", info: "text-info", warning: "text-warn" };

export function Toaster() {
  const list = React.useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => items,
    () => items,
  );
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:pr-6" aria-live="polite">
      <AnimatePresence initial={false}>
        {list.map((t) => {
          const Icon = icons[t.tone];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-elevated/95 px-4 py-3 shadow-2xl backdrop-blur"
            >
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", tones[t.tone])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{t.title}</p>
                {t.body && <p className="mt-0.5 text-xs text-muted">{t.body}</p>}
              </div>
              {t.action && (
                <>
                  <button
                    type="button"
                    className="-my-2 min-h-10 shrink-0 rounded-lg px-2 text-sm font-semibold text-peach hover:underline"
                    onClick={() => { t.action!.onClick(); dismiss(t.id); }}
                  >
                    {t.action.label}
                  </button>
                  {/* Action toasts can stay up for minutes (e.g. "Update available"), so they can be closed. */}
                  <button
                    type="button"
                    aria-label="Dismiss"
                    className="-my-2 -mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink"
                    onClick={() => dismiss(t.id)}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
