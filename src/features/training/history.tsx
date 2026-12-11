"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, BedDouble, ChevronRight, Footprints, History as HistoryIcon, Trash2, Trophy, X } from "lucide-react";
import { Button, Card, CardTitle, Confirm, EmptyState, NativeSelect, PageHeader, Segmented, Skeleton, Stat, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { formatDateKey, formatDuration, formatTime } from "@/lib/time";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import type { WorkoutSession, WorkoutSet } from "@/lib/types";
import { deleteWorkout, exerciseLoadType, restoreWorkout } from "@/lib/training/ops";
import { volumeOf } from "@/lib/training/stats";
import { loggedSetGaps, secondsPerRep } from "@/lib/training/set-timing";
import { RenameWorkout } from "./rename-workout";
import { HistorySetActions } from "./history-set-actions";
import { DraftNumber, DraftText } from "./draft-input";
import { exName, fmtVolume, loadSuffix, useActiveProgram, useExerciseMap, useTz, useUnit } from "./hooks";
import {
  SessionMetricsCard, SetExtras, SourceChip, cardioMetricsDetail, fmtSetDuration, hasBodyMetrics, metricsSummary, sessionDurationMs, sourceName,
} from "./imported-metrics";
import { StatusBadge } from "./status-badge";

type Filter = "all" | "completed" | "abandoned" | "live";

export function HistoryList() {
  const program = useActiveProgram();
  const exMap = useExerciseMap();
  const unit = useUnit();
  const [filter, setFilter] = React.useState<Filter>("all");
  const [dayId, setDayId] = React.useState<string>("all");
  const data = useLiveQuery(async () => {
    const sessions = (await getDb().sessions.toArray()).filter((s) => !s.deletedAt);
    sessions.sort((a, b) => ((a.startedAt ?? a.createdAt) < (b.startedAt ?? b.createdAt) ? 1 : -1));
    const sets = (await getDb().sets.toArray()).filter((s) => !s.deletedAt);
    const bySession = new Map<string, WorkoutSet[]>();
    for (const s of sets) bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
    return { sessions, bySession };
  }, []);

  const restIds = new Set((program?.days ?? []).filter((d) => d.kind === "rest").map((d) => d.id));
  const list = (data?.sessions ?? []).filter((s) => {
    if (filter === "completed" && s.status !== "completed") return false;
    if (filter === "abandoned" && s.status !== "abandoned") return false;
    if (filter === "live" && !["in_progress", "paused", "interrupted"].includes(s.status)) return false;
    if (dayId === "custom") return s.programDayId === null;
    if (dayId !== "all" && s.programDayId !== dayId) return false;
    return true;
  });

  // Group by month.
  const groups: { label: string; items: WorkoutSession[] }[] = [];
  for (const s of list) {
    const label = formatDateKey(s.dateKey, { month: "long", year: "numeric" });
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(s);
    else groups.push({ label, items: [s] });
  }

  return (
    <div className="space-y-5">
      <PageHeader title="History" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "completed", label: "Completed" },
              { value: "abandoned", label: "Abandoned" },
              { value: "live", label: "Live" },
            ]}
          />
        </div>
        <div className="w-full sm:w-52">
          <NativeSelect value={dayId} onChange={(e) => setDayId(e.target.value)} aria-label="Filter by programme day" className="h-10 text-sm">
            <option value="all">All days</option>
            {/* Numbered: templates repeat names ("Rest" ×3), which made the options indistinguishable. */}
            {(program?.days ?? []).slice().sort((a, b) => a.order - b.order).map((d) => <option key={d.id} value={d.id}>{d.order + 1}. {d.name}</option>)}
            <option value="custom">Custom workouts</option>
          </NativeSelect>
        </div>
      </div>

      {!data ? (
        <Skeleton className="h-64" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-8 w-8" />}
          title={data.sessions.length ? "No matches" : "No workouts yet"}
          action={!data.sessions.length ? <Link href="/training/workout" className="font-semibold text-peach hover:underline">Start a workout</Link> : undefined}
        />
      ) : (
        groups.map((g) => (
          <section key={g.label}>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">{g.label}</h2>
            <Card className="p-1 sm:p-1.5">
              <ul className="divide-y divide-line/50">
                {g.items.map((s) => {
                  const sets = data.bySession.get(s.id) ?? [];
                  const done = sets.filter((x) => x.completedAt && x.kind !== "warmup");
                  const prs = sets.filter((x) => x.isPr).length;
                  const vol = volumeOf(sets, (x) => exerciseLoadType(exMap.get(x.exerciseId), x.exerciseId));
                  const rest = !!s.programDayId && restIds.has(s.programDayId);
                  const src = sourceName(s.metrics);
                  // Imported watch workouts can have no sets: show time and heart rate, not "0 sets · 0 kg".
                  const summary = rest
                    ? "Active rest"
                    : sets.length === 0 && s.metrics
                      ? [formatDuration(sessionDurationMs(s)), metricsSummary(s.metrics)].filter(Boolean).join(" · ")
                      : `${formatDuration(sessionDurationMs(s))} · ${done.length} sets · ${fmtVolume(vol, unit)} ${unit}`;
                  return (
                    <li key={s.id}>
                      <Link href={`/training/history/${s.id}`} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-white/5">
                        <div className="tnum w-11 shrink-0 text-center">
                          <div className="text-lg font-bold leading-none">{formatDateKey(s.dateKey, { day: "numeric" })}</div>
                          <div className="text-[10px] uppercase text-muted">{formatDateKey(s.dateKey, { weekday: "short" })}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-ink">{s.name}</span>
                            <StatusBadge session={s} rest={rest} />
                          </div>
                          <div className="tnum mt-0.5 truncate text-xs text-muted">
                            {summary}
                            {prs > 0 && <span className="text-peach"> · {prs} PR</span>}
                            {src && <span> · {src}</span>}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))
      )}
    </div>
  );
}

// ------------------------------------------------------------------ session detail

export function SessionDetail({ id }: { id: string }) {
  const router = useRouter();
  const exMap = useExerciseMap();
  const unit = useUnit();
  const tz = useTz();
  const program = useActiveProgram();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const data = useLiveQuery(async () => {
    const session = await getDb().sessions.get(id);
    if (!session) return null;
    const wes = (await getDb().sessionExercises.where("sessionId").equals(id).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.order - b.order);
    const sets = (await getDb().sets.where("sessionId").equals(id).toArray()).filter((s) => !s.deletedAt).sort((a, b) => a.order - b.order);
    const cardio = (await getDb().cardio.where("sessionId").equals(id).toArray()).filter((c) => !c.deletedAt);
    return { session, wes, sets, cardio };
  }, [id]);

  if (data === undefined) return <Skeleton className="h-96" />;
  if (data === null || data.session.deletedAt) {
    return (
      <EmptyState
        title="Session not found"
        action={<Link href="/training/history" className="font-semibold text-peach hover:underline">Back to history</Link>}
      />
    );
  }
  const { session, wes, sets, cardio } = data;
  const done = sets.filter((s) => s.completedAt && s.kind !== "warmup");
  const vol = volumeOf(sets, (x) => exerciseLoadType(exMap.get(x.exerciseId), x.exerciseId));
  const prs = sets.filter((s) => s.isPr);
  const rest = !!session.programDayId && (program?.days ?? []).some((d) => d.id === session.programDayId && d.kind === "rest");
  const live = ["in_progress", "paused", "interrupted"].includes(session.status);
  const duration = sessionDurationMs(session);
  // Pure Apple Health strength workouts arrive with heart rate but no exercises.
  const noLifts = wes.length === 0 && sets.length === 0;
  const m = session.metrics ?? null;
  // Some imports distribute completion times across the session instead of recording them.
  const gaps = m?.source ? new Map<string, number>() : loggedSetGaps(sets.filter((set) => !set.metrics?.addedFromHistory));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-2">
        <Link href="/training/history" className="-ml-2 grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-ink" aria-label="Back to history">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight">{session.name}</h1>
            <StatusBadge session={session} rest={rest} />
          </div>
          <p className="text-sm text-muted">
            {formatDateKey(session.dateKey, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            {session.startedAt && !rest ? ` · ${formatTime(session.startedAt, tz)}${session.endedAt ? `–${formatTime(session.endedAt, tz)}` : ""}` : ""}
            {session.programWeek ? ` · week ${session.programWeek}` : ""}
            {session.isCalibration ? " · calibration" : ""}
            {session.isDeload ? " · deload" : ""}
          </p>
          {m && <SourceChip metrics={m} className="mt-1.5" />}
        </div>
        {live ? (
          <Link href="/training/workout" className="inline-flex h-10 items-center rounded-xl bg-peach px-4 text-sm font-semibold text-bg">Open</Link>
        ) : (
          <div className="flex shrink-0 items-center">
            <RenameWorkout key={session.id} session={session} />
            <Button variant="ghost" size="icon" className="size-11" onClick={() => setConfirmDelete(true)} aria-label="Delete session">
              <Trash2 className="size-5" />
            </Button>
          </div>
        )}
      </div>

      {rest ? (
        <Card className="flex items-center gap-3">
          <BedDouble className="h-6 w-6 text-info" />
          <p className="text-sm text-muted">Active rest day</p>
        </Card>
      ) : noLifts && m ? (
        <Card>
          <div className="grid grid-cols-3 gap-4">
            <Stat label="Duration" value={formatDuration(duration)} />
            <Stat label="Avg HR" value={m.avgHr != null ? String(Math.round(m.avgHr)) : "–"} unit={m.avgHr != null ? "bpm" : undefined} />
            <Stat
              label="Calories"
              value={m.activeKcal != null ? String(Math.round(m.activeKcal)) : m.totalKcal != null ? String(Math.round(m.totalKcal)) : "–"}
              unit={m.activeKcal != null || m.totalKcal != null ? "kcal" : undefined}
            />
          </div>
          <p className="mt-3 border-t border-line/50 pt-3 text-xs text-muted">
            {m.activityType && /strength|functional|core|cross/i.test(m.activityType) ? "Strength workout" : "Workout"} recorded without exercise details.
          </p>
        </Card>
      ) : (
        <Card>
          <div className="grid grid-cols-3 gap-4">
            <Stat label={session.activeMs > 0 ? "Active" : "Duration"} value={formatDuration(duration)} />
            <Stat label={`Volume (${unit})`} value={fmtVolume(vol, unit)} />
            <Stat label="Sets" value={String(done.length)} sub={prs.length ? `${prs.length} PR` : undefined} />
          </div>
          {(session.pausedMs > 0 || session.interruptedMs > 0) && (
            <p className="tnum mt-3 border-t border-line/50 pt-3 text-xs text-muted">
              {session.pausedMs > 0 && `Paused ${formatDuration(session.pausedMs)}`}
              {session.pausedMs > 0 && session.interruptedMs > 0 && " · "}
              {session.interruptedMs > 0 && `Interrupted ${formatDuration(session.interruptedMs)}`}
            </p>
          )}
        </Card>
      )}

      {!rest && hasBodyMetrics(m) && <SessionMetricsCard metrics={m} />}

      {m?.description?.trim() && (
        <Card>
          <CardTitle>Description</CardTitle>
          <p className="whitespace-pre-line text-sm text-muted">{m.description.trim()}</p>
        </Card>
      )}

      {wes.map((we) => {
        const ex = exMap.get(we.exerciseId);
        const lt = exerciseLoadType(ex, we.exerciseId);
        const exSets = sets.filter((s) => s.workoutExerciseId === we.id);
        const timed = exSets.some((s) => s.reps === null && (s.metrics?.durationSec ?? 0) > 0);
        return (
          <Card key={we.id}>
            <CardTitle action={<Link href={`/training/exercises/${we.exerciseId}`} className="text-xs font-semibold text-peach hover:underline">Exercise</Link>}>
              <span className="normal-case tracking-normal text-base font-bold text-ink">{exName(exMap, we.exerciseId)}</span>
            </CardTitle>
            {exSets.length === 0 ? (
              <p className="text-sm text-muted">No sets.</p>
            ) : (
              <div className="-mx-1">
                <div className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_3.5rem_2.5rem] items-center gap-2 px-1 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span>Set</span>
                  <span>{unit}{loadSuffix(lt) ? ` ${loadSuffix(lt)}` : ""}</span>
                  <span>{timed ? "Reps / time" : "Reps"}</span>
                  <span>RIR</span>
                  <span />
                </div>
                <ul className="space-y-1.5">
                  {exSets.map((s, i) => {
                    const timedSet = s.reps === null && (s.metrics?.durationSec ?? 0) > 0;
                    const gap = gaps.get(s.id);
                    const durationSec = s.metrics?.durationSec;
                    const pace = secondsPerRep(durationSec, s.reps);
                    return (
                    <li key={s.id} className={cn("space-y-0.5 rounded-lg px-1 py-1", !s.completedAt && "opacity-55")}>
                      <div className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_3.5rem_2.5rem] items-center gap-2">
                      <span className="flex items-center gap-1 text-xs font-semibold text-muted">
                        {s.kind === "warmup" ? "Prep" : s.kind === "top" ? "Top" : `${s.kind === "backoff" ? "B" : ""}${exSets.slice(0, i + 1).filter((x) => x.kind === s.kind).length}`}
                        {s.isPr && <Trophy className="h-3 w-3 text-peach" aria-label="PR" />}
                      </span>
                      <DraftNumber
                        value={s.weight === null ? null : round(kgTo(s.weight, unit), 2)}
                        saveKey={`${s.id}:w`}
                        onCommit={(v) => repo.update("sets", s.id, { weight: v === null ? null : round(toKg(v, unit), 3) })}
                        className="h-10 text-center"
                        aria-label={`Weight, set ${i + 1}`}
                      />
                      {timedSet ? (
                        <span className="tnum grid h-10 place-items-center rounded-xl border border-line/50 bg-bg/40 text-sm font-semibold text-ink" aria-label={`Time, set ${i + 1}`}>
                          {fmtSetDuration(s.metrics?.durationSec ?? 0)}
                        </span>
                      ) : (
                        <DraftNumber value={s.reps} decimals={false} saveKey={`${s.id}:r`} onCommit={(v) => repo.update("sets", s.id, { reps: v })} className="h-10 text-center" aria-label={`Reps, set ${i + 1}`} />
                      )}
                      <DraftNumber value={s.rir} saveKey={`${s.id}:i`} onCommit={(v) => repo.update("sets", s.id, { rir: v })} className="h-10 px-1 text-center" aria-label={`RIR, set ${i + 1}`} />
                      <button
                        onClick={async () => {
                          await repo.remove("sets", s.id);
                          toast.info("Set deleted", { action: { label: "Undo", onClick: () => void repo.restore("sets", s.id) } });
                        }}
                        className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-bad"
                        aria-label={`Delete set ${i + 1}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                      </div>
                      <SetExtras metrics={s.metrics} showDuration={false} />
                      {(gap != null || (durationSec != null && durationSec > 0 && !timedSet)) && (
                        <div className="tnum flex flex-wrap gap-x-3 gap-y-1 pl-14 text-xs text-muted">
                          {gap != null && <span title="Time since the previous set was logged in this workout">{formatDuration(gap)} since last set log</span>}
                          {!timedSet && durationSec != null && durationSec > 0 && <span>Set time {fmtSetDuration(durationSec)}</span>}
                          {pace != null && <span>{fmtNum(pace)} s/rep avg</span>}
                        </div>
                      )}
                    </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {session.status === "completed" && <HistorySetActions exerciseId={we.id} unit={unit} />}
            {we.notes && <p className="mt-2 rounded-lg bg-bg/50 p-2 text-sm text-muted">{we.notes}</p>}
          </Card>
        );
      })}

      {cardio.length > 0 && (
        <Card>
          <CardTitle>Cardio</CardTitle>
          <ul className="space-y-1.5">
            {cardio.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <Footprints className="h-4 w-4 text-good" />
                <span className="capitalize text-ink">{c.type}</span>
                <span className="tnum min-w-0 truncate text-muted">
                  {[
                    `${fmtNum(c.durationMin, 0)} min`,
                    c.distanceKm !== null ? `${fmtNum(c.distanceKm, 2)} km` : "",
                    c.inclinePct !== null ? `${fmtNum(c.inclinePct)}%` : "",
                    c.speedKmh !== null ? `${fmtNum(c.speedKmh)} km/h` : "",
                    c.avgHr !== null ? `${c.avgHr} bpm` : "",
                    ...cardioMetricsDetail(c),
                  ].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle>Notes</CardTitle>
        <DraftText
          value={session.notes}
          saveKey={`session-notes:${session.id}`}
          onCommit={(v) => repo.update("sessions", session.id, { notes: v })}
          placeholder="Add notes"
          className="min-h-20 text-sm"
          aria-label="Session notes"
        />
      </Card>

      <Confirm
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        danger
        title="Delete this session?"
        body="Removes it from history and the rotation."
        confirmLabel="Delete"
        onConfirm={async () => {
          const ids = await deleteWorkout(session.id);
          toast.info("Session deleted", { action: { label: "Undo", onClick: () => void restoreWorkout(session.id, ids) } });
          router.push("/training/history");
        }}
      />
    </div>
  );
}
