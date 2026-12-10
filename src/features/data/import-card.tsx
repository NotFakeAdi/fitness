"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarRange, Check, ChevronDown, Dumbbell, FileUp, HeartPulse, Watch } from "lucide-react";
import { Badge, Button, Card, CardTitle, Collapse, ProgressBar, Sheet, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDateKey } from "@/lib/time";
import type { ImportPlan, ImportPreview } from "@/lib/import/types";
import type { ImportSource } from "@/lib/types";

// ------------------------------------------------------------------ sources

interface SourceInfo {
  id: ImportSource;
  title: string;
  subtitle: string;
  accept: string;
  extensions: string[];
  fileHint: string;
  steps: string[];
  note?: string;
  icon: React.ReactNode;
}

const SOURCES: SourceInfo[] = [
  {
    id: "hevy",
    title: "Hevy",
    subtitle: "Workouts, sets, RPE and supersets",
    accept: ".csv,text/csv",
    extensions: [".csv"],
    fileHint: "workouts.csv",
    steps: ["Open Hevy and go to Profile", "Settings → Export & Import Data", "Export workouts, then pick the CSV here"],
    icon: <Dumbbell className="h-5 w-5" aria-hidden />,
  },
  {
    id: "apple_health",
    title: "Apple Health",
    subtitle: "Bevel, Apple Watch and other apps that save workouts to Health",
    accept: ".zip,.xml,application/zip,application/xml,text/xml",
    extensions: [".zip", ".xml"],
    fileHint: "export.zip",
    steps: ["Open the Health app and tap your photo", "Export All Health Data", "Save export.zip to Files, then pick it here"],
    note: "Bevel saves its workouts to Apple Health, so they come in from this export. Bevel's own strain score isn't exported; Dusk computes its own Effort score from heart rate.",
    icon: <Watch className="h-5 w-5" aria-hidden />,
  },
];

const sourceById = (id: ImportSource) => SOURCES.find((s) => s.id === id)!;

async function planFor(source: ImportSource, file: File, onProgress: (f: number) => void): Promise<ImportPlan> {
  // Loaded on demand: the parsers (and the zip reader) stay out of the Data page bundle.
  if (source === "hevy") {
    const { planHevyImport } = await import("@/lib/import/hevy");
    return planHevyImport(await file.text());
  }
  const { planHealthImport } = await import("@/lib/import/health");
  return planHealthImport(file, { onProgress });
}

// ------------------------------------------------------------------ state

type Step =
  | { kind: "parsing"; progress: number | null }
  | { kind: "preview"; plan: ImportPlan }
  | { kind: "applying"; plan: ImportPlan; progress: number }
  | { kind: "done"; result: ImportPreview }
  | { kind: "error"; message: string; plan?: ImportPlan };

interface Flow {
  source: ImportSource;
  fileName: string;
  fileSize: number;
  step: Step;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function fmtSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

function nothingNew(p: ImportPreview) {
  return p.workouts + p.merged + p.sets + p.cardio + p.bodyweights + p.newExercises.length === 0;
}

// ------------------------------------------------------------------ card

export function ImportCard() {
  const inputs = React.useRef<Partial<Record<ImportSource, HTMLInputElement | null>>>({});
  const [flow, setFlow] = React.useState<Flow | null>(null);
  /** Bumped on every new pick / close so a slow parse cannot overwrite a newer flow. */
  const run = React.useRef(0);

  const busy = flow?.step.kind === "parsing" || flow?.step.kind === "applying";

  async function onPick(source: ImportSource, file: File | undefined) {
    const input = inputs.current[source];
    if (input) input.value = "";
    if (!file) return;
    const info = sourceById(source);
    const token = ++run.current;
    const base = { source, fileName: file.name, fileSize: file.size };
    const lower = file.name.toLowerCase();
    if (!info.extensions.some((ext) => lower.endsWith(ext))) {
      setFlow({ ...base, step: { kind: "error", message: `Pick the ${info.fileHint} file from the ${info.title} export (${info.extensions.join(" or ")}).` } });
      return;
    }
    setFlow({ ...base, step: { kind: "parsing", progress: source === "hevy" ? null : 0 } });
    try {
      const plan = await planFor(source, file, (f) => {
        if (run.current !== token) return;
        setFlow((cur) => (cur && cur.step.kind === "parsing" ? { ...cur, step: { kind: "parsing", progress: clamp01(f) } } : cur));
      });
      if (run.current !== token) return;
      setFlow({ ...base, step: { kind: "preview", plan } });
    } catch (e) {
      if (run.current !== token) return;
      setFlow({ ...base, step: { kind: "error", message: errText(e) } });
    }
  }

  async function doImport() {
    if (!flow || flow.step.kind !== "preview") return;
    const plan = flow.step.plan;
    const token = run.current;
    setFlow({ ...flow, step: { kind: "applying", plan, progress: 0 } });
    try {
      const result = await plan.apply((f) => {
        if (run.current !== token) return;
        setFlow((cur) => (cur && cur.step.kind === "applying" ? { ...cur, step: { ...cur.step, progress: clamp01(f) } } : cur));
      });
      if (run.current !== token) return;
      setFlow((cur) => (cur ? { ...cur, step: { kind: "done", result } } : cur));
    } catch (e) {
      if (run.current !== token) return;
      // The plan is safe to re-apply (duplicates are skipped), so offer a retry.
      setFlow((cur) => (cur ? { ...cur, step: { kind: "error", message: errText(e), plan } } : cur));
    }
  }

  function close() {
    if (busy && flow?.step.kind === "applying") return; // never leave a half-written import unattended
    run.current++;
    setFlow(null);
  }

  const info = flow ? sourceById(flow.source) : null;

  return (
    <Card>
      <CardTitle>Import from other apps</CardTitle>
      <p className="mb-3 text-sm text-muted">Bring in past workouts. Anything already imported is skipped, so running an import again is safe.</p>

      <ul className="space-y-2.5">
        {SOURCES.map((s) => (
          <li key={s.id}>
            <SourceTile
              info={s}
              disabled={busy}
              onChoose={() => inputs.current[s.id]?.click()}
            />
            <input
              ref={(el) => { inputs.current[s.id] = el; }}
              type="file"
              accept={s.accept}
              className="hidden"
              aria-label={`Choose ${s.title} export file`}
              onChange={(e) => void onPick(s.id, e.target.files?.[0])}
            />
          </li>
        ))}
      </ul>

      <Sheet
        open={!!flow}
        onOpenChange={(v) => !v && close()}
        title={info ? `Import from ${info.title}` : "Import"}
        description={flow ? `${flow.fileName} · ${fmtSize(flow.fileSize)}` : undefined}
        footer={flow ? <SheetFooter flow={flow} onClose={close} onImport={() => void doImport()} onRetry={() => flow.step.kind === "error" && flow.step.plan && setFlow({ ...flow, step: { kind: "preview", plan: flow.step.plan } })} onChooseAgain={() => { if (flow) inputs.current[flow.source]?.click(); }} /> : null}
      >
        {flow && <SheetBody flow={flow} />}
      </Sheet>
    </Card>
  );
}

const clamp01 = (f: number) => (Number.isFinite(f) ? Math.max(0, Math.min(1, f)) : 0);

// ------------------------------------------------------------------ source tile

function SourceTile({ info, disabled, onChoose }: { info: SourceInfo; disabled: boolean; onChoose: () => void }) {
  const [open, setOpen] = React.useState(false);
  const howId = `import-how-${info.id}`;
  return (
    <div className="rounded-xl border border-line/60 bg-bg/40">
      <div className="flex items-center gap-3 p-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line/60 bg-elevated text-peach">{info.icon}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{info.title}</p>
          <p className="text-xs text-muted">{info.subtitle}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={onChoose} disabled={disabled} className="shrink-0">
          <FileUp className="h-4 w-4" /> Choose file
        </Button>
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={howId}
        className="flex w-full items-center justify-between gap-2 border-t border-line/50 px-3 py-2.5 text-left text-xs font-medium text-muted hover:text-ink"
      >
        How to export <span className="font-normal">({info.fileHint})</span>
        <ChevronDown className={cn("ml-auto h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <Collapse open={open}>
        <div id={howId} className="space-y-2 px-3 pb-3">
          <ol className="space-y-1.5">
            {info.steps.map((step, i) => (
              <li key={i} className="flex gap-2.5 text-sm text-ink">
                <span className="tnum grid h-5 w-5 shrink-0 place-items-center rounded-full bg-elevated text-[11px] font-semibold text-muted">{i + 1}</span>
                <span className="min-w-0">{step}</span>
              </li>
            ))}
          </ol>
          {info.note && <p className="rounded-lg bg-info/8 p-2.5 text-xs text-muted">{info.note}</p>}
        </div>
      </Collapse>
    </div>
  );
}

// ------------------------------------------------------------------ sheet

function SheetBody({ flow }: { flow: Flow }) {
  const step = flow.step;
  switch (step.kind) {
    case "parsing":
      return (
        <Progress
          label={flow.source === "apple_health" ? "Reading your Health export" : "Reading your Hevy workouts"}
          hint={flow.source === "apple_health" ? "Large exports can take a minute. Keep this page open." : undefined}
          value={step.progress}
        />
      );
    case "preview":
      return <PreviewSummary preview={step.plan.preview} mode="preview" />;
    case "applying":
      return <Progress label="Importing" hint="Keep this page open until it finishes." value={step.progress} />;
    case "done":
      return <PreviewSummary preview={step.result} mode="done" />;
    case "error":
      return (
        <div role="alert" className="flex gap-3 rounded-xl border border-bad/30 bg-bad/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bad" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{step.plan ? "The import stopped" : "Couldn't read this file"}</p>
            <p className="mt-0.5 break-words text-muted">{step.message}</p>
            {step.plan && <p className="mt-1.5 text-xs text-muted">Anything already written stays. Trying again skips it.</p>}
          </div>
        </div>
      );
  }
}

function SheetFooter({ flow, onClose, onImport, onRetry, onChooseAgain }: {
  flow: Flow; onClose: () => void; onImport: () => void; onRetry: () => void; onChooseAgain: () => void;
}) {
  const step = flow.step;
  switch (step.kind) {
    case "parsing":
      return <Button variant="ghost" onClick={onClose}>Cancel</Button>;
    case "preview": {
      const empty = nothingNew(step.plan.preview);
      return (
        <>
          <Button variant="ghost" onClick={onClose}>{empty ? "Close" : "Cancel"}</Button>
          <Button onClick={onImport} disabled={empty}>
            <FileUp className="h-4 w-4" /> Import{step.plan.preview.workouts > 0 ? ` ${plural(step.plan.preview.workouts, "workout")}` : ""}
          </Button>
        </>
      );
    }
    case "applying":
      return <Button disabled>Importing…</Button>;
    case "done":
      return (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Link
            href="/training/history"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-peach px-4 text-sm font-semibold text-bg hover:brightness-110"
          >
            Open history <ArrowRight className="h-4 w-4" />
          </Link>
        </>
      );
    case "error":
      return (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {step.plan ? <Button onClick={onRetry}>Back to summary</Button> : <Button variant="secondary" onClick={onChooseAgain}><FileUp className="h-4 w-4" /> Choose another file</Button>}
        </>
      );
  }
}

function Progress({ label, hint, value }: { label: string; hint?: string; value: number | null }) {
  return (
    <div className="space-y-3 py-2" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-ink">{label}…</span>
        {value !== null && <span className="tnum text-muted">{Math.round(value * 100)}%</span>}
      </div>
      {value === null ? <Skeleton className="h-2 rounded-full" /> : <ProgressBar value={value} />}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ summary

function Tile({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className={cn("rounded-xl border border-line/50 bg-bg/40 p-3", value === 0 && "opacity-60")}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted">{icon}{label}</div>
      <div className="tnum mt-1 text-2xl font-bold tracking-tight text-ink">{value.toLocaleString("en-GB")}</div>
    </div>
  );
}

function PreviewSummary({ preview: p, mode }: { preview: ImportPreview; mode: "preview" | "done" }) {
  const [showNew, setShowNew] = React.useState(false);
  const empty = nothingNew(p);
  const range = p.dateRange
    ? p.dateRange.from === p.dateRange.to
      ? formatDateKey(p.dateRange.from, { day: "numeric", month: "short", year: "numeric" })
      : `${formatDateKey(p.dateRange.from, { day: "numeric", month: "short", year: "numeric" })} – ${formatDateKey(p.dateRange.to, { day: "numeric", month: "short", year: "numeric" })}`
    : null;

  return (
    <div className="space-y-4 text-sm">
      {mode === "done" ? (
        <div className="flex items-center gap-3 rounded-xl border border-good/30 bg-good/10 p-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-good/20 text-good"><Check className="h-4 w-4" aria-hidden /></span>
          <p className="text-ink">{empty ? "Nothing new to add. Your data was already here." : "Import complete."}</p>
        </div>
      ) : empty ? (
        <p className="rounded-xl border border-line/60 bg-bg/40 p-3 text-muted">Everything in this file is already in Dusk. Nothing to import.</p>
      ) : (
        <p className="text-muted">This will be added:</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Tile label="Workouts" value={p.workouts} icon={<Dumbbell className="h-3.5 w-3.5" aria-hidden />} />
        <Tile label="Sets" value={p.sets} />
        <Tile label="Cardio" value={p.cardio} icon={<HeartPulse className="h-3.5 w-3.5" aria-hidden />} />
        <Tile label="Bodyweights" value={p.bodyweights} />
      </div>

      <dl className="divide-y divide-line/50 rounded-xl border border-line/50">
        {range && (
          <Row label={<><CalendarRange className="h-3.5 w-3.5" aria-hidden /> Dates</>} value={range} />
        )}
        {p.merged > 0 && <Row label="Added to existing workouts" value={plural(p.merged, "workout")} hint="Heart rate or details added to workouts already in Dusk" />}
        <Row label="Skipped as duplicates" value={p.duplicates > 0 ? p.duplicates.toLocaleString("en-GB") : "None"} />
      </dl>

      {p.newExercises.length > 0 && (
        <div className="rounded-xl border border-line/50">
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            aria-expanded={showNew}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
          >
            <span className="font-medium text-ink">New exercises</span>
            <Badge tone="accent">{p.newExercises.length}</Badge>
            <ChevronDown className={cn("ml-auto h-4 w-4 text-muted transition-transform", showNew && "rotate-180")} aria-hidden />
          </button>
          <Collapse open={showNew}>
            <div className="border-t border-line/50 px-3 py-2.5">
              <p className="mb-2 text-xs text-muted">No match in your library, so {mode === "done" ? "these were" : "these will be"} added as custom exercises.</p>
              <ul className="flex flex-wrap gap-1.5">
                {p.newExercises.map((n) => (
                  <li key={n} className="rounded-lg border border-line/60 bg-bg/40 px-2 py-1 text-xs text-ink">{n}</li>
                ))}
              </ul>
            </div>
          </Collapse>
        </div>
      )}

      {p.warnings.length > 0 && (
        <div className="rounded-xl border border-warn/30 bg-warn/8 p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-warn">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {plural(p.warnings.length, "note")}
          </p>
          <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 text-xs text-muted">
            {p.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, hint }: { label: React.ReactNode; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2.5">
      <dt className="min-w-0">
        <span className="flex items-center gap-1.5 text-muted">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted/80">{hint}</span>}
      </dt>
      <dd className="tnum shrink-0 text-right font-medium text-ink">{value}</dd>
    </div>
  );
}
