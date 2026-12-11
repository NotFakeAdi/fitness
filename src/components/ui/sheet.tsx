"use client";
import * as React from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

/** Bottom sheet on mobile, centred dialog on desktop. */
export function Sheet({ open, onOpenChange, title, description, children, footer, wide, footerClassName, titleAction }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode;
  children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
  footerClassName?: string; titleAction?: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </Dialog.Overlay>
            {/* With a description Radix links it itself; without one, opt out explicitly (no duplicate sr-only text). */}
            <Dialog.Content asChild forceMount {...(description ? {} : { "aria-describedby": undefined })}>
              <motion.div
                className={cn(
                  "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border border-line bg-sheet shadow-2xl outline-none",
                  "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl",
                  wide ? "sm:max-w-3xl" : "sm:max-w-lg",
                )}
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 40 }}
                transition={{ type: "spring", stiffness: 420, damping: 38 }}
              >
                <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line sm:hidden" />
                <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
                  <div className="min-w-0">
                    <Dialog.Title className="text-lg font-bold text-ink">{title}</Dialog.Title>
                    {(description || titleAction) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {description && <Dialog.Description className="mt-0.5 text-sm text-muted">{description}</Dialog.Description>}
                        {titleAction}
                      </div>
                    )}
                  </div>
                  <Dialog.Close className="-m-1 shrink-0 rounded-lg p-2.5 text-muted transition-colors hover:bg-white/5 hover:text-ink" aria-label="Close">
                    <X className="h-5 w-5" />
                  </Dialog.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
                {footer && <div className={cn("shrink-0 flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]", footerClassName)}>{footer}</div>}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Confirmation dialog. */
export function Confirm({ open, onOpenChange, title, body, confirmLabel = "Confirm", danger, onConfirm }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; body?: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void | Promise<void>;
}) {
  const [busy, setBusy] = React.useState(false);
  // A double tap must not run the action twice.
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} disabled={busy} onClick={() => void run()}>{confirmLabel}</Button>
        </>
      }
    >
      {body && <div className="text-sm text-muted">{body}</div>}
    </Sheet>
  );
}
