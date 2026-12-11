"use client";
import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Footprints, Trophy } from "lucide-react";
import { Badge, Button, Card, CardTitle, NumberInput, Segmented, Stat, toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { formatDuration } from "@/lib/time";
import { fmtNum } from "@/lib/units";
import type { CardioEntry } from "@/lib/types";
import { exerciseLoadType, type FinishResult } from "@/lib/training/ops";
import { isLegDay } from "@/lib/training/rotation";
import { volumeOf } from "@/lib/training/stats";
import { exName, fmtLoad, fmtVolume, useExerciseMap, useRotation, useUnit } from "./hooks";
import { WorkoutShare } from "./workout-share";
import { RecommendationCard } from "./recommendation-card";

type CardioType = CardioEntry["type"];
const CARDIO: { value: CardioType; label: string }[] = [
  { value: "incline walk", label: "Incline walk" },
  { value: "elliptical", label: "Elliptical" },
  { value: "walk", label: "Walk" },
  { value: "bike", label: "Bike" },
  { value: "stair master", label: "Stairs" },
  { value: "intervals", label: "Intervals" },
];
const DEFAULTS: Partial<Record<CardioType, { durationMin: number; inclinePct: number | null; speedKmh: number | null }>> = {
  "incline walk": { durationMin: 20, inclinePct: 10, speedKmh: 5 },
  elliptical: { durationMin: 20, inclinePct: null, speedKmh: null },
  walk: { durationMin: 30, inclinePct: null, speedKmh: null },
};

export function FinishSummary({ sessionId, result }: { sessionId: string; result: FinishResult | null }) {
  const exMap = useExerciseMap();
  const unit = useUnit();
  const session = useLiveQuery(() => getDb().sessions.get(sessionId), [sessionId]);
  const sets = useLiveQuery(async () => (await getDb().sets.where("sessionId").equals(sessionId).toArray()).filter(repo.alive), [sessionId]);
  const recIds = React.useMemo(() => result?.created.map((r) => r.id) ?? [], [result]);
  const recs = useLiveQuery(async () => (await getDb().recommendations.bulkGet(recIds)).filter((r) => !!r), [recIds]);
  const cardio = useLiveQuery(async () => (await getDb().cardio.where("sessionId").equals(sessionId).toArray()).filter(repo.alive), [sessionId]);
  const { rotation } = useRotation();

  if (!session || !sets) return null;
  const done = sets.filter((s) => s.completedAt && s.kind !== "warmup");
  const volume = volumeOf(sets, (s) => exerciseLoadType(exMap.get(s.exerciseId), s.exerciseId));
  const prs = sets.filter((s) => s.isPr);
  const holds = result?.verdicts.filter((v) => !v.decision.persist) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-10">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 26 }} className="pt-2 text-center">
        <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-full bg-good/15 text-good">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{session.status === "completed" ? "Workout complete" : "Workout ended"}</h1>
        <p className="mt-1 text-sm text-muted">{session.name}{session.programWeek ? ` · week ${session.programWeek}` : ""}</p>
      </motion.div>

      {session.status === "completed" && !session.stoppedForSafety && (
        <div className="mx-auto max-w-sm space-y-3">
          <WorkoutShare session={session} exercises={exMap} unit={unit} />
          <Link href="/training" className="flex h-12 items-center justify-center rounded-xl bg-peach font-semibold text-bg">Done</Link>
          <a href="#workout-review" className="block py-2 text-center text-sm font-semibold text-muted hover:text-ink">Review workout and log cardio</a>
        </div>
      )}

      <Card id="workout-review" className="scroll-mt-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Active time" value={formatDuration(session.activeMs)} />
          <Stat label={`Volume (${unit})`} value={fmtVolume(volume, unit)} />
          <Stat label="Sets" value={done.length} />
          <Stat label="PRs" value={prs.length} />
        </div>
        {(session.pausedMs > 0 || session.interruptedMs > 0) && (
          <p className="mt-3 text-xs text-muted">
            Paused {formatDuration(session.pausedMs)} · away {formatDuration(session.interruptedMs)} (not counted as active)
          </p>
        )}
      </Card>

      {prs.length > 0 && (
        <Card>
          <CardTitle>Personal records</CardTitle>
          <ul className="space-y-2">
            {prs.map((s) => (
              <li key={s.id} className="flex items-center gap-3">
                <Trophy className="h-4 w-4 text-peach" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{exName(exMap, s.exerciseId)}</span>
                <span className="tnum text-sm text-ink">{fmtLoad(s.weight, unit, exerciseLoadType(exMap.get(s.exerciseId), s.exerciseId))} × {s.reps}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle>Next time</CardTitle>
        {recs && recs.length > 0 ? (
          <div className="space-y-2.5">
            <p className="text-sm text-muted">Nothing changes until you accept.</p>
            {recs.map((r) => <RecommendationCard key={r!.id} rec={r!} />)}
          </div>
        ) : (
          <p className="text-sm text-muted">{result ? "No load changes recommended from this session." : "Recommendations are created when a programme workout is finished."}</p>
        )}
        {holds.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-line/60 pt-3">
            {holds.map((h) => (
              <li key={h.programExerciseId} className="text-sm">
                <span className="font-semibold text-ink">{exName(exMap, h.exerciseId)}:</span> <span className="text-muted">{h.decision.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <CardioCard sessionId={sessionId} dateKey={session.dateKey} legDayNext={isLegDay(rotation?.next)} nextName={rotation?.next?.name ?? null} saved={cardio ?? []} />

      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Link href={`/training/history/${sessionId}`} className="inline-flex h-12 items-center rounded-xl border border-line px-5 font-semibold text-ink hover:bg-white/5">View details</Link>
        <Link href="/training" className="inline-flex h-12 items-center rounded-xl bg-peach px-6 font-semibold text-bg">Done</Link>
      </div>
    </div>
  );
}

function CardioCard({ sessionId, dateKey, legDayNext, nextName, saved }: { sessionId: string; dateKey: string; legDayNext: boolean; nextName: string | null; saved: CardioEntry[] }) {
  const [type, setType] = React.useState<CardioType>("incline walk");
  const [duration, setDuration] = React.useState<number | null>(20);
  const [incline, setIncline] = React.useState<number | null>(10);
  const [speed, setSpeed] = React.useState<number | null>(5);
  const [busy, setBusy] = React.useState(false);
  const hard = type === "stair master" || type === "intervals";

  const pick = (t: CardioType) => {
    setType(t);
    const d = DEFAULTS[t];
    if (d) {
      setDuration(d.durationMin);
      setIncline(d.inclinePct);
      setSpeed(d.speedKmh);
    }
  };

  const save = async () => {
    if (!duration || duration <= 0) {
      toast.error("Enter the duration");
      return;
    }
    setBusy(true);
    await repo.create("cardio", {
      dateKey, startedAt: new Date().toISOString(), sessionId, type, durationMin: duration, distanceKm: null,
      inclinePct: incline, resistance: null, speedKmh: speed, avgHr: null, notes: "",
    });
    setBusy(false);
    toast.success("Cardio logged", { body: `${type}, ${duration} min` });
  };

  return (
    <Card>
      <CardTitle>Post-workout cardio</CardTitle>
      {saved.length > 0 && (
        <ul className="mb-3 space-y-1">
          {saved.map((c) => (
            <li key={c.id} className="flex items-center gap-2 text-sm">
              <Footprints className="h-4 w-4 text-good" aria-hidden />
              <span className="capitalize text-ink">{c.type}</span>
              <span className="tnum text-muted">{c.durationMin} min{c.inclinePct !== null ? ` · ${fmtNum(c.inclinePct)}%` : ""}{c.speedKmh !== null ? ` · ${fmtNum(c.speedKmh)} km/h` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        <Segmented size="sm" value={type} onChange={pick} options={CARDIO} />
      </div>
      {hard && legDayNext && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-sm text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {nextName ?? "The next session"} is a leg day. Programme rule: no stair master or intervals the day before legs. An easy incline walk or the elliptical is better.
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <label className="text-xs text-muted">Minutes<NumberInput value={duration} onValue={setDuration} className="mt-1" aria-label="Duration in minutes" /></label>
        <label className="text-xs text-muted">Incline %<NumberInput value={incline} onValue={setIncline} className="mt-1" aria-label="Incline percent" /></label>
        <label className="text-xs text-muted">km/h<NumberInput value={speed} onValue={setSpeed} className="mt-1" aria-label="Speed in km per hour" /></label>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <Badge tone="neutral">Optional</Badge>
        <Button onClick={save} disabled={busy} size="lg">Log cardio</Button>
      </div>
    </Card>
  );
}

