"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, ClipboardList, Hammer, LayoutGrid } from "lucide-react";
import { Badge, Button, EmptyState, Sheet, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import { createCustomProgram, createProgramFromTemplate, loadOwnerProgram, OWNER_USERNAMES } from "@/lib/programs/create";
import { getMyProfile } from "@/lib/social/api";
import { DAYS_PER_WEEK_OPTIONS, liftDayNames, templatesForDays, type ProgramTemplate } from "@/lib/programs/templates";
import { mutateProgram } from "@/lib/training/ops";
import { useTodayKey } from "./hooks";

/**
 * Shared "how many days a week → pick a split" chooser. Used by onboarding and by the
 * "Choose a split" sheet on the Training and Programme pages.
 * Controlled: `selected` is a template id, or null for "decide later" / nothing picked.
 */
export function SplitChooser({ days, onDays, selected, onSelect, laterOption }: {
  days: number | null;
  onDays: (d: number) => void;
  selected: string | null;
  onSelect: (templateId: string | null) => void;
  /** Adds an "I'll build my own later" card (onboarding). Selected when `selected` is null. */
  laterOption?: boolean;
}) {
  const list = days ? templatesForDays(days) : [];
  return (
    <div className="space-y-5">
      <div>
        <p id="split-days-label" className="mb-2 text-sm font-semibold text-ink">Days per week</p>
        <div role="radiogroup" aria-labelledby="split-days-label" className="grid grid-cols-5 gap-2">
          {DAYS_PER_WEEK_OPTIONS.map((d) => {
            const on = d === days;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${d} days a week`}
                onClick={() => onDays(d)}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-xl border text-center transition-colors active:scale-[0.97]",
                  on ? "border-peach bg-peach text-bg" : "border-line/70 bg-bg/30 text-ink hover:border-muted",
                )}
              >
                <span className="tnum text-lg font-bold leading-none">{d}</span>
                <span className={cn("mt-1 text-[11px] font-semibold", on ? "text-bg" : "text-muted")}>days</span>
              </button>
            );
          })}
        </div>
      </div>

      <div role="radiogroup" aria-label="Split" className="space-y-2.5">
        {days === null && !laterOption && <p className="py-2 text-center text-sm text-muted">Pick your days</p>}
        {list.map((t) => (
          <TemplateCard key={t.id} t={t} on={selected === t.id} onClick={() => onSelect(t.id)} />
        ))}
        {laterOption && (
          <OptionCard
            on={selected === null}
            onClick={() => onSelect(null)}
            icon={<Hammer className="h-5 w-5" aria-hidden />}
            title="I'll build my own later"
            body="Start without a programme"
          />
        )}
      </div>
    </div>
  );
}

function TemplateCard({ t, on, onClick }: { t: ProgramTemplate; on: boolean; onClick: () => void }) {
  const names = liftDayNames(t);
  return (
    <OptionCard
      on={on}
      onClick={onClick}
      icon={<LayoutGrid className="h-5 w-5" aria-hidden />}
      title={t.name}
      badge={<Badge>{t.level}</Badge>}
      body={t.description}
    >
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${t.name} days`}>
        {names.map((n, i) => (
          <li key={i} className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", on ? "bg-peach/20 text-ink" : "bg-white/6 text-muted")}>{n}</li>
        ))}
      </ul>
    </OptionCard>
  );
}

function OptionCard({ on, onClick, icon, title, badge, body, children }: {
  on: boolean; onClick: () => void; icon: React.ReactNode; title: string; badge?: React.ReactNode; body: string; children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={title}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-colors",
        on ? "border-peach/70 bg-peach/10" : "border-line/70 bg-surface/70 hover:border-muted",
      )}
    >
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", on ? "bg-peach text-bg" : "bg-elevated text-muted")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink">{title}</span>
          {badge}
        </span>
        <span className={cn("mt-0.5 block text-sm text-muted", !on && "line-clamp-1")}>{body}</span>
        {children}
      </span>
      <span aria-hidden className={cn("mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border", on ? "border-peach bg-peach text-bg" : "border-line")}>
        {on && <Check className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}

/** The chooser in a sheet: creates the picked split as the active programme. */
export function SplitPickerSheet({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated?: () => void }) {
  const today = useTodayKey();
  const hasActive = useLiveQuery(async () => (await getDb().programs.toArray()).some((p) => p.active && !p.deletedAt), []);
  const [days, setDays] = React.useState<number | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  /** Every close goes through here, so the next open starts fresh. */
  const change = (v: boolean) => {
    if (!v) {
      setDays(null);
      setSelected(null);
    }
    onOpenChange(v);
  };

  const create = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const p = await createProgramFromTemplate(selected, { startDate: today });
      toast.success(`${p.name} is your programme`);
      change(false);
      onCreated?.();
    } catch (e) {
      toast.error("Could not create the programme", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={change}
      title="Choose a split"
      description={hasActive ? "Current programme is kept, switched off" : undefined}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => change(false)}>Cancel</Button>
          <Button disabled={!selected || busy} onClick={() => void create()}>
            <Check className="h-4 w-4" /> Use this split
          </Button>
        </>
      }
    >
      <OwnerProgramCard onDone={() => { change(false); onCreated?.(); }} />
      <SplitChooser
        days={days}
        onDays={(d) => {
          setDays(d);
          setSelected((s) => (s && templatesForDays(d).some((t) => t.id === s) ? s : null));
        }}
        selected={selected}
        onSelect={setSelected}
      />
    </Sheet>
  );
}

/** Creates an empty programme and opens it in the programme editor. */
export function useBuildOwn() {
  const today = useTodayKey();
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const build = async () => {
    setBusy(true);
    try {
      await createCustomProgram({ startDate: today });
      toast.success("Empty programme created");
      router.push("/training/program");
    } catch (e) {
      toast.error("Could not create the programme", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return { build, busy };
}

/** "No programme" empty state with the two ways forward. */
export function NoProgrammeState({ compact, className }: { compact?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const { build, busy } = useBuildOwn();
  const inactive = useLiveQuery(async () => (await getDb().programs.toArray()).filter((p) => !p.deletedAt && !p.active), []);
  return (
    <>
      <EmptyState
        className={className}
        icon={<ClipboardList className="h-7 w-7" />}
        title="No programme yet"
        body="Pick a split or build your own"
        action={
          <div className="flex flex-col items-center gap-3">
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setOpen(true)}><LayoutGrid className="h-4 w-4" /> Choose a split</Button>
              <Button variant="outline" disabled={busy} onClick={() => void build()}><Hammer className="h-4 w-4" /> Build my own</Button>
            </div>
            {!compact && inactive && inactive.length > 0 && (
              <div className="text-xs text-muted">
                Turn back on:{" "}
                {inactive.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {i > 0 && ", "}
                    <button
                      type="button"
                      className="font-semibold text-peach underline-offset-2 hover:underline"
                      onClick={() => void mutateProgram(p.id, () => ({ active: true })).then(() => toast.success(`${p.name} is on`))}
                    >
                      {p.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        }
      />
      <SplitPickerSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Owner-only shortcut: load the coach programme (PPL Powerbuilding) in one tap. */
function OwnerProgramCard({ onDone }: { onDone: () => void }) {
  const [owner, setOwner] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    getMyProfile()
      .then((me) => { if (live) setOwner(!!me?.username && OWNER_USERNAMES.includes(me.username)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  if (!owner) return null;
  const load = async () => {
    setBusy(true);
    try {
      const p = await loadOwnerProgram();
      toast.success(`${p.name} is your programme`);
      onDone();
    } catch (e) {
      toast.error("Could not load the programme", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-peach/40 bg-peach/10 p-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-ink">PPL Powerbuilding · Block 1</div>
        <div className="text-xs text-muted">Your coach programme · 6 days</div>
      </div>
      <Button size="sm" disabled={busy} onClick={() => void load()}>
        <Check className="h-4 w-4" /> Load
      </Button>
    </div>
  );
}
