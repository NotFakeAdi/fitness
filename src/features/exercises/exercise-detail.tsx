"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, LineChart as LineChartIcon, ListChecks, Pencil, RotateCcw, SearchX, Trash2, Wrench } from "lucide-react";
import { Badge, Button, Card, CardTitle, Collapse, Confirm, EmptyState, FadeIn, Skeleton, Stat, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useSettings } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import { fmtNum, kgTo } from "@/lib/units";
import type { Exercise, WeightUnit } from "@/lib/types";
import { cap, equipmentLabel, loadTypeLabel, patternLabel, resolveVariation } from "@/lib/exercises/catalog";
import type { HistorySet } from "@/lib/exercises/history";
import {
  deleteCustomExercise, restoreExercise, useExercise, useExerciseHistory, useExercises, useProgrammeUsage,
} from "@/lib/exercises/hooks";
import { ExerciseMedia, ExerciseThumb } from "./exercise-media";
import { MuscleMap } from "./muscle-map";
import { HistoryChart } from "./history-chart";
import { ExerciseFormSheet } from "./exercise-form";

const fmtSet = (s: Pick<HistorySet, "weight" | "reps">, unit: WeightUnit) =>
  s.weight === null ? `${s.reps} reps` : `${fmtNum(kgTo(s.weight, unit), 2)} ${unit} × ${s.reps}`;

function Steps({ items, ordered = true }: { items: string[]; ordered?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-muted">None yet</p>;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className="space-y-2.5">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-ink/90">
          {ordered ? (
            <span className="tnum mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-peach/12 text-[11px] font-bold text-peach">{i + 1}</span>
          ) : (
            <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-warn/80" />
          )}
          <span className="min-w-0">{t}</span>
        </li>
      ))}
    </Tag>
  );
}

function CueSection({ icon, title, count, defaultOpen, children }: {
  icon: React.ReactNode; title: string; count: number; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(!!defaultOpen);
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-peach/10 text-peach">{icon}</span>
        <span className="min-w-0 flex-1 font-semibold text-ink">{title}</span>
        <span className="tnum text-xs text-muted">{count}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
      </Collapse>
    </section>
  );
}

function MuscleList({ label, muscles, tone }: { label: string; muscles: string[]; tone: "peach" | "rose" }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-xs font-medium text-muted">{label}</p>
      {muscles.length ? (
        <div className="flex flex-wrap gap-1.5">
          {muscles.map((m) => (
            <span key={m} className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone === "peach" ? "bg-peach/15 text-peach" : "bg-rose/25 text-good")}>
              {cap(m)}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">None</p>
      )}
    </div>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const exercise = useExercise(id);
  if (exercise === undefined) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-10 w-2/3" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Skeleton className="aspect-[4/3]" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }
  if (exercise === null) {
    return (
      <div>
        <BackLink />
        <EmptyState
          icon={<SearchX className="h-8 w-8" />}
          title="Exercise not found"
          action={<Link href="/training/exercises" className="text-sm font-semibold text-peach hover:underline">Browse the library</Link>}
        />
      </div>
    );
  }
  return <Detail exercise={exercise} />;
}

function BackLink() {
  return (
    <Link href="/training/exercises" className="mb-1 inline-flex min-h-10 items-center gap-1 rounded-lg pr-2 text-sm font-medium text-muted transition-colors hover:text-ink">
      <ChevronLeft className="h-4 w-4" /> Exercises
    </Link>
  );
}

function Detail({ exercise: ex }: { exercise: Exercise }) {
  const router = useRouter();
  const settings = useSettings();
  const unit: WeightUnit = settings?.weightUnit ?? "kg";
  const library = useExercises();
  const usage = useProgrammeUsage(ex.id);
  const history = useExerciseHistory(ex.id, ex.loadType);
  const [editing, setEditing] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const byId = React.useMemo(() => new Map((library ?? []).map((e) => [e.id, e])), [library]);
  const variations = ex.variations.map((v) => ({ raw: v, ex: library ? resolveVariation(v, byId, library) : null }));
  const inProgramme = (usage ?? []).some((u) => u.active);

  async function doDelete() {
    await deleteCustomExercise(ex.id);
    toast.info("Exercise deleted", { body: ex.name, action: { label: "Undo", onClick: () => void restoreExercise(ex.id) } });
    router.push("/training/exercises");
  }

  return (
    <div className="min-w-0">
      <BackLink />

      {ex.deletedAt && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          <span>Deleted exercise</span>
          <Button size="sm" variant="secondary" onClick={() => void restoreExercise(ex.id)}><RotateCcw className="h-4 w-4" /> Restore</Button>
        </div>
      )}

      <FadeIn>
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3 sm:mb-7">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{ex.name}</h1>
            {ex.aliases.length > 0 && <p className="mt-1 text-sm text-muted">Also called {ex.aliases.join(", ")}</p>}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge>{equipmentLabel(ex.equipment)}</Badge>
              <Badge>{patternLabel(ex.pattern)}</Badge>
              {inProgramme && <Badge tone="accent">In programme</Badge>}
              {ex.isCustom && <Badge tone="info">Custom</Badge>}
            </div>
          </div>
          {ex.isCustom && !ex.deletedAt && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>
              <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button>
            </div>
          )}
        </header>
      </FadeIn>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Card><ExerciseMedia exercise={ex} /></Card>

          <Card>
            <CardTitle>Performance</CardTitle>
            <Performance exercise={ex} history={history} unit={unit} />
          </Card>

          <Card className="p-0 sm:p-0">
            <div className="divide-y divide-line/50">
              <CueSection icon={<ListChecks className="h-4 w-4" />} title="Technique" count={ex.instructions.length} defaultOpen>
                <Steps items={ex.instructions} />
              </CueSection>
              <CueSection icon={<Wrench className="h-4 w-4" />} title="Setup" count={ex.setup.length}>
                <Steps items={ex.setup} />
              </CueSection>
              <CueSection icon={<AlertTriangle className="h-4 w-4" />} title="Common mistakes" count={ex.mistakes.length}>
                <Steps items={ex.mistakes} ordered={false} />
              </CueSection>
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card>
            <CardTitle>Muscles</CardTitle>
            <MuscleMap primary={ex.primaryMuscles} secondary={ex.secondaryMuscles} />
            <div className="mt-4 grid gap-3 border-t border-line/60 pt-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <MuscleList label="Target" muscles={ex.primaryMuscles} tone="peach" />
              <MuscleList label="Secondary" muscles={ex.secondaryMuscles} tone="rose" />
            </div>
          </Card>

          <Card>
            <CardTitle>Details</CardTitle>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div><dt className="text-xs text-muted">Equipment</dt><dd className="mt-0.5 font-semibold text-ink">{equipmentLabel(ex.equipment)}</dd></div>
              <div><dt className="text-xs text-muted">Category</dt><dd className="mt-0.5 font-semibold text-ink">{cap(ex.category)}</dd></div>
              <div><dt className="text-xs text-muted">Pattern</dt><dd className="mt-0.5 font-semibold text-ink">{patternLabel(ex.pattern)}</dd></div>
              <div><dt className="text-xs text-muted">Load logged as</dt><dd className="mt-0.5 font-semibold text-ink">{loadTypeLabel(ex.loadType)}</dd></div>
            </dl>
          </Card>

          <Card>
            <CardTitle><span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" /> In your programme</span></CardTitle>
            {!usage ? (
              <Skeleton className="h-16" />
            ) : usage.length === 0 ? (
              <p className="text-sm text-muted">Not in your programme</p>
            ) : (
              <ul className="space-y-2.5">
                {usage.map((u, i) => (
                  <li key={`${u.programId}-${u.dayId}-${i}`} className="rounded-xl border border-line/60 bg-bg/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink">{u.dayName} <span className="font-normal text-muted">· {u.focus}</span></p>
                      <Badge tone={u.role === "main" ? "accent" : "neutral"}>{u.role === "main" ? "Main lift" : "Accessory"}</Badge>
                    </div>
                    <p className="tnum mt-1 text-sm text-ink/90">
                      {u.role === "main"
                        ? `Top set ${u.repMin ?? "?"}–${u.repMax ?? "?"} reps${u.backoffSets ? ` + ${u.backoffSets} back-off sets` : ""}`
                        : `${u.sets} × ${u.repMin ?? "?"}–${u.repMax ?? "?"} reps${u.perSide ? " per side" : ""}`}
                      {u.targetRir !== null && <span className="text-muted"> · {fmtNum(u.targetRir)} RIR</span>}
                    </p>
                    {u.notes && <p className="mt-1.5 text-xs leading-relaxed text-muted">{u.notes}</p>}
                    {!u.active && <p className="mt-1 text-xs text-muted/70">{u.programName} (inactive)</p>}
                  </li>
                ))}
              </ul>
            )}
            <Link href="/training/program" className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peach hover:underline">
              View programme <ChevronRight className="h-4 w-4" />
            </Link>
          </Card>

          <Card>
            <CardTitle>Variations</CardTitle>
            {variations.length === 0 ? (
              <p className="text-sm text-muted">None listed</p>
            ) : (
              <ul className="space-y-1">
                {variations.map(({ raw, ex: v }) =>
                  v ? (
                    <li key={raw}>
                      <Link href={`/training/exercises/${encodeURIComponent(v.id)}`} className="group flex items-center gap-3 rounded-xl p-1.5 transition-colors hover:bg-white/5">
                        <ExerciseThumb exerciseId={v.id} exercise={v} size={40} />
                        <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-ink">{v.name}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ) : (
                    <li key={raw} className="px-1.5 py-2 text-sm text-ink/80">{raw}</li>
                  ),
                )}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {ex.isCustom && (
        <>
          <ExerciseFormSheet open={editing} onOpenChange={setEditing} exercise={ex} />
          <Confirm
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={`Delete “${ex.name}”?`}
            body="Logged sets keep their history."
            confirmLabel="Delete"
            danger
            onConfirm={doDelete}
          />
        </>
      )}
    </div>
  );
}

function Performance({ exercise: ex, history, unit }: { exercise: Exercise; history: ReturnType<typeof useExerciseHistory>; unit: WeightUnit }) {
  if (!history) return <Skeleton className="h-48" />;
  if (history.sessions.length === 0) {
    return (
      <EmptyState
        className="py-8"
        icon={<LineChartIcon className="h-7 w-7" />}
        title="No history yet"
      />
    );
  }
  const assisted = ex.loadType === "assisted";
  const recent = history.sessions.slice(0, 6);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label={assisted ? "Least assistance" : "Best set"}
          value={history.best ? fmtSet(history.best, unit) : "–"}
          sub={history.best ? formatDateKey(history.best.dateKey) : undefined}
          className="[&_.tnum]:text-xl"
        />
        <Stat
          label="Best e1RM"
          value={history.bestE1rm?.e1rm != null ? fmtNum(kgTo(history.bestE1rm.e1rm, unit), 1) : "–"}
          unit={history.bestE1rm?.e1rm != null ? unit : undefined}
          sub={history.bestE1rm ? `from ${fmtSet(history.bestE1rm, unit)}` : assisted ? "Not used for assisted" : "Needs 1–12 reps"}
          className="[&_.tnum]:text-xl"
        />
        <Stat label="Sessions" value={history.sessions.length} className="[&_.tnum]:text-xl" />
        <Stat label="Working sets" value={history.totalSets} className="[&_.tnum]:text-xl" />
      </div>

      <HistoryChart sessions={history.sessions} loadType={ex.loadType} unit={unit} />

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Recent sessions</p>
        <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/60">
          {recent.map((s) => (
            <li key={s.sessionId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-bg/25 px-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{formatDateKey(s.dateKey)}</p>
                <p className="truncate text-xs text-muted">{s.name} · {s.workingSets} {s.workingSets === 1 ? "set" : "sets"}</p>
              </div>
              <div className="text-right">
                <p className="tnum font-semibold text-ink">{fmtSet(s.top, unit)}</p>
                {s.bestE1rm !== null && <p className="tnum text-xs text-muted">e1RM {fmtNum(kgTo(s.bestE1rm, unit), 1)} {unit}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
