"use client";
/** Sticky logger header: name, week badges, Stop, options menu, active clock, pause and Finish. */
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, CheckCircle2, MoreHorizontal, NotebookPen, Pause, Play, Plus, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { Badge, Button, Menu } from "@/components/ui";
import { cn } from "@/lib/cn";
import { repo } from "@/lib/repo";
import { formatDuration } from "@/lib/time";
import type { WeightUnit, WorkoutSession } from "@/lib/types";
import { activeElapsed, pause, resume } from "@/lib/training/clock";
import { DraftLine } from "./draft-input";
import { fmtVolume } from "./hooks";

export function WorkoutHeader({
  session, now, unit, volume, done, total, busy, onStop, onNotes, onAddExercise, onEnd, onDelete, onFinish,
}: {
  session: WorkoutSession;
  now: number;
  unit: WeightUnit;
  volume: number;
  done: number;
  total: number;
  busy: boolean;
  onStop: () => void;
  onNotes: () => void;
  onAddExercise: () => void;
  onEnd: () => void;
  onDelete: () => void;
  onFinish: () => void;
}) {
  const paused = session.status === "paused";
  return (
    <div className="sticky top-0 z-30 -mx-4 border-b border-line/50 bg-bg/90 px-4 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
      <div className="flex items-center gap-1">
        <Link href="/training" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Leave the logger (the workout keeps running)">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          {session.programId === null ? (
            <DraftLine
              value={session.name}
              saveKey={`session-name:${session.id}`}
              onCommit={(v) => repo.update("sessions", session.id, { name: v.trim() || "Custom workout" })}
              className="-ml-1 h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1 text-sm font-bold text-ink outline-none hover:border-line focus:border-peach/70"
              aria-label="Workout name"
              placeholder="Custom workout"
            />
          ) : (
            <div className="truncate text-sm font-bold text-ink">{session.name}</div>
          )}
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            {session.programWeek ? <span>Week {session.programWeek}</span> : <span>Custom</span>}
            {session.isCalibration && <Badge tone="info">Calibration</Badge>}
            {session.isDeload && <Badge tone="warn">Deload</Badge>}
          </div>
        </div>
        <button
          onClick={onStop}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-bad/40 bg-bad/10 px-3 text-sm font-semibold text-bad active:scale-95"
          aria-label="Stop for safety"
        >
          <ShieldAlert className="h-4 w-4" /> Stop
        </button>
        <Menu
          trigger={
            <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Workout options">
              <MoreHorizontal className="h-5 w-5" />
            </button>
          }
          items={[
            { label: "Workout notes", icon: <NotebookPen className="h-4 w-4" />, onSelect: onNotes },
            { label: "Add exercise", icon: <Plus className="h-4 w-4" />, onSelect: onAddExercise },
            "separator",
            { label: "End without finishing", icon: <XCircle className="h-4 w-4" />, onSelect: onEnd },
            { label: "Delete workout", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: onDelete },
          ]}
        />
      </div>

      <div className="mt-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className={cn("tnum text-3xl font-bold leading-none tracking-tight", paused ? "text-warn" : "text-ink")} aria-label="Active time">
            {formatDuration(activeElapsed(session, now))}
          </div>
          <div className="tnum mt-1 text-xs text-muted">
            {fmtVolume(volume, unit)} {unit} · {done}/{total} sets{paused ? " · paused" : ""}
          </div>
        </div>
        <button
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-line bg-elevated text-ink transition-transform active:scale-95"
          onClick={() => void repo.update("sessions", session.id, paused ? resume(session, Date.now()) : pause(session, Date.now()))}
          aria-label={paused ? "Resume workout" : "Pause workout"}
        >
          {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
        </button>
        <Button size="lg" onClick={onFinish} disabled={busy}>
          <CheckCircle2 className="h-5 w-5" /> Finish
        </Button>
      </div>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-line/50" aria-hidden>
        <motion.div className="h-full rounded-full bg-peach" animate={{ width: `${total ? (done / total) * 100 : 0}%` }} transition={{ type: "spring", stiffness: 140, damping: 24 }} />
      </div>
    </div>
  );
}

/** Full-width banner under the header while the workout is paused. */
export function PausedBanner({ session }: { session: WorkoutSession }) {
  return (
    <motion.button
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => void repo.update("sessions", session.id, resume(session, Date.now()))}
      className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-warn/40 bg-warn/10 py-3 text-sm font-semibold text-warn"
    >
      <Play className="h-4 w-4" /> Paused. Tap to resume
    </motion.button>
  );
}
