"use client";
import * as React from "react";
import Link from "next/link";
import { BedDouble, Check, CheckCircle2, Dumbbell, Play } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState, Skeleton, buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDateKey, formatDuration } from "@/lib/time";
import type { Program, ProgramDay } from "@/lib/types";
import { activeElapsed } from "@/lib/training/clock";
import type { RotationState } from "@/lib/training/rotation";
import { exName, fmtRange, useExerciseMap, useLiveSession, useNow, useRotation } from "./hooks";

export function WeekBadges({ rotation, program }: { rotation: RotationState; program: Program }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rotation.notStarted ? (
        <Badge>Starts {formatDateKey(program.startDate)}</Badge>
      ) : rotation.finishedBlock ? (
        <Badge tone="info">Block finished</Badge>
      ) : (
        <Badge tone="accent">Week {rotation.week} of {program.weeks}</Badge>
      )}
      {rotation.isCalibration && <Badge tone="info">Calibration</Badge>}
      {rotation.isDeload && <Badge tone="warn">Deload</Badge>}
    </div>
  );
}

/** Compact list of a day's exercises (or the rest-day note). */
export function DayPreview({ day, limit }: { day: ProgramDay; limit?: number }) {
  const exMap = useExerciseMap();
  if (day.kind === "rest") return <p className="text-sm text-muted">{day.notes || "No lifting today."}</p>;
  const list = limit ? day.exercises.slice(0, limit) : day.exercises;
  return (
    <ul className="divide-y divide-line/50">
      {list.map((e) => (
        <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 truncate text-ink">
            {exName(exMap, e.exerciseId)}
            {e.role === "main" && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wider text-peach">main</span>}
          </span>
          <span className="tnum shrink-0 text-xs text-muted">
            {e.role === "main" ? `1 × ${fmtRange(e.repMin, e.repMax)} + ${e.backoffSets ?? 0} back-off` : `${e.sets} × ${fmtRange(e.repMin, e.repMax)}`}
          </span>
        </li>
      ))}
      {limit && day.exercises.length > limit && <li className="py-2 text-xs text-muted">+{day.exercises.length - limit} more</li>}
    </ul>
  );
}

/** Today's session card (training page + Home). */
export function TodayCard({ className, compact }: { className?: string; compact?: boolean }) {
  const { program, rotation } = useRotation();
  const live = useLiveSession();
  const exMap = useExerciseMap();
  const now = useNow(1000, !!live);
  if (program === undefined || (program && !rotation)) return <Skeleton className={cn("h-48", className)} />;
  if (!program || !rotation) {
    return (
      <Card className={className}>
        <CardTitle>Today</CardTitle>
        <EmptyState icon={<Dumbbell className="h-7 w-7" />} title="No programme" body="Log a custom workout any time." action={<Link href="/training/workout?start=empty" className={buttonClass("primary")}>Empty workout</Link>} />
      </Card>
    );
  }
  const { next, doneToday } = rotation;
  return (
    <Card className={cn("overflow-hidden p-0 sm:p-0", className)}>
      <div className="bg-gradient-to-br from-rose/35 via-plum/25 to-transparent p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Today</div>
            {live ? (
              <h2 className="mt-1 truncate text-2xl font-bold tracking-tight">{live.name}</h2>
            ) : doneToday ? (
              <h2 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight"><CheckCircle2 className="h-6 w-6 text-good" /> Done</h2>
            ) : (
              <h2 className="mt-1 truncate text-2xl font-bold tracking-tight">{next?.name ?? "–"}</h2>
            )}
            <p className="mt-0.5 text-sm text-muted">
              {live
                ? live.status === "interrupted" ? "Interrupted: resume or discard." : live.status === "paused" ? "Paused" : "In progress"
                : doneToday
                  ? `Next: ${next?.name ?? "–"} tomorrow`
                  : next?.kind === "rest" ? "Active rest day" : next?.focus}
            </p>
          </div>
          <WeekBadges rotation={rotation} program={program} />
        </div>
      </div>
      <div className="p-4 sm:p-5">
        {live ? (
          <div className="flex items-center justify-between gap-3">
            <span className="tnum text-3xl font-bold">{formatDuration(activeElapsed(live, now))}</span>
            <Link href="/training/workout" className={buttonClass("primary", "lg")}>
              <Play className="h-5 w-5" /> Resume
            </Link>
          </div>
        ) : (
          <>
            {next && !compact && <DayPreview day={next} limit={6} />}
            {next && compact && next.kind === "lift" && (
              <p className="truncate text-sm text-muted">
                {next.exercises.length} exercises
                {next.exercises.some((e) => e.role === "main") && ` · ${next.exercises.filter((e) => e.role === "main").map((e) => exName(exMap, e.exerciseId)).join(", ")}`}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {!doneToday && next?.kind === "lift" && (
                <Link href="/training/workout?start=program" className={buttonClass("primary", "lg", "flex-1")}>
                  <Play className="h-5 w-5" /> Start {next.name}
                </Link>
              )}
              {!doneToday && next?.kind === "rest" && (
                <Link href="/training/workout" className={buttonClass("primary", "lg", "flex-1")}>
                  <BedDouble className="h-5 w-5" /> Rest day
                </Link>
              )}
              <Link href="/training/workout?start=empty" className={buttonClass("outline", "lg", doneToday ? "flex-1" : undefined)}>
                Empty workout
              </Link>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

export function RotationStrip({ className }: { className?: string }) {
  const { rotation } = useRotation();
  if (!rotation) return <Skeleton className={cn("h-20", className)} />;
  return (
    <div className={cn("grid grid-cols-7 gap-1.5", className)} role="list" aria-label="Rotation">
      {rotation.strip.map(({ day, state, dateKey }) => (
        <div
          key={day.id}
          role="listitem"
          aria-label={`${day.name}: ${state === "done" ? "done" : state === "next" ? (rotation.doneToday ? "next, tomorrow" : "next") : "upcoming"}`}
          className={cn(
            "flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center",
            state === "next" ? "border-peach/60 bg-peach/10" : state === "done" ? "border-good/25 bg-good/[0.06]" : "border-line/60 bg-bg/30",
          )}
        >
          <span className={cn("grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold", state === "done" ? "bg-good text-bg" : state === "next" ? "bg-peach text-bg" : "bg-white/6 text-muted")}>
            {state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : day.kind === "rest" ? <BedDouble className="h-3.5 w-3.5" /> : day.order + 1}
          </span>
          <span className="w-full truncate text-[10px] font-semibold leading-tight text-ink sm:text-xs">{day.name}</span>
          <span className="w-full truncate text-[9px] text-muted sm:text-[10px]">{dateKey ? formatDateKey(dateKey, { day: "numeric", month: "short" }) : state === "next" ? (rotation.doneToday ? "tmrw" : "next") : " "}</span>
        </div>
      ))}
    </div>
  );
}
