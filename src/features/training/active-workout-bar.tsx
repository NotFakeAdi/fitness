"use client";
import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Dumbbell, Pause, Play, Timer, XCircle } from "lucide-react";
import { Confirm, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { repo } from "@/lib/repo";
import { formatDuration, formatTime } from "@/lib/time";
import { activeElapsed, restRemaining, resume } from "@/lib/training/clock";
import { abandonWorkout } from "@/lib/training/ops";
import { useLiveSession, useNow, useSessionLifecycle, useTz } from "./hooks";

/**
 * Floating bar on every non-workout page while a workout is live. It also runs the session
 * lifecycle (interruption detection + heartbeats) so time accounting is correct wherever the app is open.
 */
export function ActiveWorkoutBar() {
  const session = useLiveSession();
  const tz = useTz();
  useSessionLifecycle(session?.id);
  const now = useNow(1000, !!session);
  const [discard, setDiscard] = React.useState(false);

  const rest = session?.restTimer ? restRemaining(session.restTimer, now) : 0;
  const interrupted = session?.status === "interrupted";
  const at = session?.segmentStartedAt ?? session?.lastSeenAt;

  return (
    <>
      {/* Extra scroll room so the floating bar never covers the end of the page. */}
      {session && <div aria-hidden className="h-8 shrink-0 lg:h-12" />}
      <AnimatePresence>
        {session && (
          <motion.div
            key="awb"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 lg:bottom-6 lg:left-auto lg:right-6 lg:w-[26rem]"
          >
            <div className={cn("flex items-center gap-3 rounded-2xl border bg-elevated/95 p-2 pl-3 shadow-2xl backdrop-blur-xl", interrupted ? "border-warn/50" : "border-peach/40")}>
              {interrupted ? (
                <>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-warn/15 text-warn"><Pause className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-ink">Workout interrupted{at ? ` at ${formatTime(at, tz)}` : ""}</div>
                    <div className="truncate text-xs text-muted">{session.name}</div>
                  </div>
                  <button
                    onClick={() => setDiscard(true)}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-bad"
                    aria-label="Discard interrupted workout"
                  >
                    <XCircle className="h-5 w-5" />
                  </button>
                  <Link
                    href="/training/workout"
                    onClick={() => void repo.update("sessions", session.id, resume(session, Date.now()))}
                    className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-peach px-3.5 text-sm font-semibold text-bg"
                  >
                    <Play className="h-4 w-4" /> Resume
                  </Link>
                </>
              ) : (
                <Link href="/training/workout" className="flex min-w-0 flex-1 items-center gap-3" aria-label={`Return to ${session.name}`}>
                  <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-peach/15 text-peach">
                    <Dumbbell className="h-4 w-4" />
                    {session.status === "in_progress" && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-good" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-ink">{session.name}</div>
                    <div className="tnum text-xs text-muted">
                      {session.status === "paused" ? "Paused · " : ""}
                      {formatDuration(activeElapsed(session, now))}
                    </div>
                  </div>
                  {rest > 0 && (
                    <span className="tnum flex shrink-0 items-center gap-1 rounded-lg bg-bg/60 px-2 py-1 text-sm font-semibold text-peach" aria-label={`Rest ${Math.ceil(rest)} seconds`}>
                      <Timer className="h-3.5 w-3.5" /> {formatDuration(Math.ceil(rest) * 1000)}
                    </span>
                  )}
                  <span className="flex h-11 shrink-0 items-center rounded-xl bg-peach px-3.5 text-sm font-semibold text-bg">Open</span>
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Confirm
        open={discard}
        onOpenChange={setDiscard}
        danger
        title="Discard this workout?"
        body="It ends now and is kept in history as abandoned with the sets you completed. It will not drive progression."
        confirmLabel="Discard"
        onConfirm={async () => {
          if (!session) return;
          await abandonWorkout(session.id);
          toast.info("Workout discarded", { body: "Kept in history as abandoned." });
        }}
      />
    </>
  );
}
