"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BedDouble, CheckCircle2, Dumbbell, Play, Plus } from "lucide-react";
import { Button, Card, Confirm, EmptyState } from "@/components/ui";
import { startEmptyWorkout, startProgramWorkout } from "@/lib/training/ops";
import { sortedDays } from "@/lib/training/rotation";
import { useRotation } from "./hooks";
import { SafetySheet } from "./safety";
import { DayChooser, DayPreview, ROTATION_NOTE, WeekBadges } from "./today-card";
import { logRestDay, useSelectedDay } from "./selection";
import { LoggerSkeleton } from "./workout-states";

type StartAction = { kind: "program"; dayId: string } | { kind: "empty" };

/**
 * Start panel: the user decides. Any programme day can be started (the sequence pick is only marked
 * "Suggested"), the rest day can be logged any time, and an empty custom workout is always available.
 * Training twice in one day only asks for confirmation.
 * URL: ?start=program&day=<dayId> | ?start=empty opens the flow straight away.
 */
export function StartPanel() {
  const router = useRouter();
  const params = useSearchParams();
  const { program, rotation, today } = useRotation();
  const [picked, setPicked] = useSelectedDay();
  const [pending, setPending] = React.useState<StartAction | null>(null);
  const [alreadyAsk, setAlreadyAsk] = React.useState(false);
  const [safety, setSafety] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const request = (a: StartAction) => {
    setPending(a);
    if (rotation?.doneToday) setAlreadyAsk(true);
    else setSafety(true);
  };

  // Handle ?start= once the rotation is known (state set during render, not in an effect).
  const startParam = params.get("start");
  const dayParam = params.get("day");
  const [handledStart, setHandledStart] = React.useState<null | { pick: string | null }>(null);
  if (!handledStart && program !== undefined && (rotation || program === null) && (startParam === "program" || startParam === "empty")) {
    let pick: string | null = null;
    if (startParam === "empty") request({ kind: "empty" });
    else if (program && rotation) {
      const d = program.days.find((x) => x.id === dayParam) ?? rotation.next;
      if (d) {
        pick = d.id === rotation.next?.id ? null : d.id;
        if (d.kind === "lift") request({ kind: "program", dayId: d.id });
      }
    }
    setHandledStart({ pick });
  }
  React.useEffect(() => {
    if (!handledStart) return;
    setPicked(handledStart.pick); // external store: synced after render
    router.replace("/training/workout");
  }, [handledStart, router, setPicked]);

  if (program === undefined || (program && !rotation)) return <LoggerSkeleton />;

  const days = program ? sortedDays(program) : [];
  const suggested = rotation?.next ?? null;
  const day = (picked && days.find((d) => d.id === picked)) || suggested;

  const start = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const d = pending.kind === "program" ? days.find((x) => x.id === pending.dayId) : null;
      if (program && d) await startProgramWorkout(program, d, today);
      else await startEmptyWorkout(today);
      setPicked(null);
      setSafety(false);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const logRest = async () => {
    if (!program || !day) return;
    await logRestDay(program, day, today);
    router.push("/training");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/training" className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Back to training">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-bold tracking-tight">Start a workout</h1>
      </div>

      {program && rotation && day ? (
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="bg-gradient-to-br from-rose/35 via-plum/30 to-transparent p-4 sm:p-5">
            <WeekBadges rotation={rotation} program={program} />
            <h2 className="mt-3 text-2xl font-bold tracking-tight">{day.name}</h2>
            <p className="text-sm text-muted">{day.kind === "rest" ? "Active rest" : `${day.focus} · ${day.exercises.length} exercises`}</p>
            {rotation.doneToday && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-good">
                <CheckCircle2 className="h-3.5 w-3.5" /> You already logged a session today.
              </p>
            )}
            {suggested && day.id !== suggested.id && (
              <p className="mt-2 text-xs text-muted">
                Up next in sequence: <span className="font-semibold text-ink">{suggested.name}</span>{" "}
                <button onClick={() => setPicked(null)} className="font-semibold text-peach underline-offset-2 hover:underline">Back to suggested</button>
              </p>
            )}
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <DayChooser program={program} rotation={rotation} selectedId={day.id} onSelect={(id) => setPicked(id === suggested?.id ? null : id)} />
            <DayPreview day={day} flags={rotation} />
            {day.kind === "rest" ? (
              <Button size="xl" className="w-full" onClick={() => { setPending(null); if (rotation.doneToday) setAlreadyAsk(true); else void logRest(); }}>
                <BedDouble className="h-5 w-5" /> Log rest day
              </Button>
            ) : (
              <Button size="xl" className="w-full" onClick={() => request({ kind: "program", dayId: day.id })}>
                <Play className="h-5 w-5 shrink-0" /> <span className="min-w-0 truncate">Start {day.name}</span>
              </Button>
            )}
            <p className="text-xs text-muted">{ROTATION_NOTE}</p>
          </div>
        </Card>
      ) : (
        <EmptyState icon={<Dumbbell className="h-8 w-8" />} title="No programme" body="There is no active programme. You can still log a custom workout." />
      )}

      <Button variant="outline" size="lg" className="w-full" onClick={() => request({ kind: "empty" })}>
        <Plus className="h-5 w-5" /> Empty workout
      </Button>
      <p className="text-center text-xs text-muted">A blank custom session: name it and add any exercises. It does not change the suggested sequence.</p>

      <SafetySheet open={safety} onOpenChange={(v) => { setSafety(v); if (!v && !busy) setPending(null); }} onAcknowledge={start} busy={busy} />
      <Confirm
        open={alreadyAsk}
        onOpenChange={setAlreadyAsk}
        title="You already logged a session today"
        body={pending ? "Start another session anyway?" : "Log the rest day anyway?"}
        confirmLabel={pending ? "Start anyway" : "Log rest day"}
        onConfirm={() => {
          if (pending) setSafety(true);
          else void logRest();
        }}
      />
    </div>
  );
}
