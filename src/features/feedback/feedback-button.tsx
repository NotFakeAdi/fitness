"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { MessageSquareWarning, Send, WifiOff } from "lucide-react";
import { Button, Segmented, Sheet, Textarea, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { FEEDBACK_MAX_CHARS } from "@/lib/admin/types";
import type { SignedIn } from "./use-signed-in-user";
import { KEYS, feedbackCooldownLeft, isStandalone, readLocal, writeLocal } from "./storage";

type Kind = "bug" | "idea";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function useOnline(): boolean {
  return React.useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/** Device context sent with feedback. No personal data beyond the browser's user agent. */
export function deviceInfo(): Record<string, unknown> {
  const info: Record<string, unknown> = {
    userAgent: navigator.userAgent,
    viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
    standalone: isStandalone(),
    online: navigator.onLine,
  };
  const version = process.env.NEXT_PUBLIC_APP_VERSION;
  if (version) info.appVersion = version;
  return info;
}

/**
 * Small floating "Feedback" button + sheet that inserts into public.feedback.
 * `lifted` raises it above the floating ActiveWorkoutBar on mobile.
 */
export function FeedbackButton({ user, lifted }: { user: SignedIn; lifted?: boolean }) {
  const pathname = usePathname();
  const online = useOnline();
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState<Kind>("bug");
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);

  // The draft survives closing the sheet and reloads, until it is sent.
  const openSheet = () => {
    if (!text) setText(readLocal(KEYS.feedbackDraft) ?? "");
    setOpen(true);
  };
  const edit = (v: string) => {
    setText(v);
    writeLocal(KEYS.feedbackDraft, v || null);
  };

  const trimmed = text.trim();
  const tooLong = trimmed.length > FEEDBACK_MAX_CHARS;
  const canSend = online && !sending && trimmed.length > 0 && !tooLong;

  const send = async () => {
    if (!canSend) return;
    const wait = feedbackCooldownLeft();
    if (wait > 0) {
      toast.info(`Try again in ${Math.ceil(wait / 1000)} s`, { body: "Your draft is saved." });
      return;
    }
    setSending(true);
    try {
      const message = kind === "bug" ? `[bug] ${trimmed}` : `[idea] ${trimmed}`;
      const { error } = await user.supabase.from("feedback").insert({
        message: message.slice(0, FEEDBACK_MAX_CHARS),
        route: pathname,
        device_info: deviceInfo(),
      });
      if (error) {
        if (/rate_limited|too many/i.test(error.message)) throw new Error("Daily feedback limit reached. Please try again tomorrow.");
        throw new Error(error.message);
      }
      writeLocal(KEYS.feedbackSentAt, String(Date.now()));
      edit("");
      setOpen(false);
      toast.success("Feedback sent");
    } catch (e) {
      toast.error("Could not send", { body: `Your draft is kept. ${e instanceof Error ? e.message : ""}`.trim() });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-label="Send feedback"
        title="Send feedback"
        className={cn(
          // Mobile: a quiet 40px icon button. Desktop: a small labelled pill.
          "pointer-events-auto fixed right-3 z-30 inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-full border border-line/70 bg-surface/80 text-xs font-semibold text-muted shadow-[var(--shadow-card)] backdrop-blur-xl transition-colors hover:border-line hover:text-ink lg:h-9 lg:w-auto lg:px-3",
          // Mobile: above the bottom nav, and above the ActiveWorkoutBar when a workout is live.
          lifted ? "bottom-[calc(9.25rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5rem+env(safe-area-inset-bottom))]",
          // Desktop: bottom-left of the content area, clear of the sidebar and the workout bar (bottom-right).
          // The sidebar is w-52 (13rem); sit 1.5rem clear of it.
          "lg:bottom-6 lg:left-[14.5rem] lg:right-auto",
        )}
      >
        <MessageSquareWarning className="h-4 w-4" aria-hidden />
        <span className="hidden lg:inline">Feedback</span>
      </button>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Feedback"
        description="Includes this page and basic device details."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
            <Button disabled={!canSend} onClick={() => void send()} className="min-w-28">
              <Send className="h-4 w-4" /> {sending ? "Sending" : "Send"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Segmented<Kind>
            value={kind}
            onChange={setKind}
            options={[{ value: "bug", label: "Bug" }, { value: "idea", label: "Idea or feedback" }]}
          />
          <label className="block">
            <span className="sr-only">Message</span>
            <Textarea
              value={text}
              onChange={(e) => edit(e.target.value)}
              rows={6}
              maxLength={FEEDBACK_MAX_CHARS + 200}
              placeholder={kind === "bug" ? "What happened, and what did you expect?" : "What would make Dusk better for you?"}
              className="min-h-36"
            />
          </label>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="truncate text-muted">Page: <span className="font-mono text-ink/80">{pathname}</span></span>
            <span className={cn("tnum shrink-0", tooLong ? "text-bad" : "text-muted")}>{trimmed.length}/{FEEDBACK_MAX_CHARS}</span>
          </div>
          {!online && (
            <p className="flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-ink">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
              Offline. Your draft is saved.
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
