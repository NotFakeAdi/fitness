"use client";
import * as React from "react";
import Link from "next/link";
import {
  ChevronDown, ChevronRight, Database, Dumbbell, Pencil, Settings2, Share2, ShieldCheck, Timer, User, Users,
} from "lucide-react";
import { Badge, Button, Card, CardTitle, Collapse, FadeIn, PageHeader, ProgressBar, Skeleton, buttonClass } from "@/components/ui";
import { SyncIndicator } from "@/components/shell/sync-indicator";
import { useSettings, useToday } from "@/lib/settings";
import { daysBetween, formatDateKey, programWeek } from "@/lib/time";
import { fmtNum, fmtWeight, kgTo } from "@/lib/units";
import type { Program, Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { ageOn, cmToFtIn, mmss, useActiveProgram, useLatestBodyweight } from "./hooks";
import { GoalsSheet, ProfileSheet } from "./profile-sheets";
import { NutritionTargetsSheet, NutritionTargetsSummary, hasAnyTarget } from "./nutrition-targets-sheet";
import { GymInventorySheet, HealthSafetySheet, gymSummary, safetySummary } from "./safety-cards";
import { SavedIndicator } from "./save";
import { SignOutButton } from "@/features/data/sync-card";
import { useSyncStatus } from "@/lib/sync";
import { SharingSettings } from "@/features/social/sharing-settings";
import { useMyProfile } from "@/features/social";

type SheetId = "profile" | "goals" | "nutrition" | "safety" | "gym";

export function ProfileView() {
  const s = useSettings();
  const sync = useSyncStatus();
  const username = useMyProfile().profile?.username ?? null;
  const [sheet, setSheet] = React.useState<null | SheetId>(null);
  const close = (v: boolean) => { if (!v) setSheet(null); };

  if (!s) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-32" />
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-44" /><Skeleton className="h-44" /></div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Profile"
        actions={
          <div className="flex items-center gap-1">
            <Link href="/profile/settings" aria-label="Settings" title="Settings" className={buttonClass("ghost", "icon")}>
              <Settings2 className="h-5 w-5" aria-hidden />
            </Link>
            {sync.configured && sync.userId ? <SignOutButton s={sync} /> : null}
          </div>
        }
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <FadeIn className="min-w-0 lg:col-span-2">
          <PersonCard s={s} username={username} onEdit={() => setSheet("profile")} />
        </FadeIn>
        <FadeIn delay={0.04} className="min-w-0">
          <BodyGoalsCard s={s} onEdit={() => setSheet("goals")} />
        </FadeIn>
        <FadeIn delay={0.08} className="min-w-0">
          <TrainingCard s={s} />
        </FadeIn>
        <FadeIn delay={0.12} className="min-w-0 lg:col-span-2">
          <NutritionCard s={s} onEdit={() => setSheet("nutrition")} />
        </FadeIn>
        <FadeIn delay={0.16} className="min-w-0 lg:col-span-2">
          <MoreCard s={s} username={username} onOpen={setSheet} />
        </FadeIn>
      </div>

      <ProfileSheet open={sheet === "profile"} onOpenChange={close} />
      <GoalsSheet open={sheet === "goals"} onOpenChange={close} />
      <NutritionTargetsSheet open={sheet === "nutrition"} onOpenChange={close} />
      <HealthSafetySheet open={sheet === "safety"} onOpenChange={close} />
      <GymInventorySheet open={sheet === "gym"} onOpenChange={close} />
      <SavedIndicator />
    </>
  );
}

// ------------------------------------------------------------------ person

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "");
}

function PersonCard({ s, username, onEdit }: { s: Settings; username: string | null; onEdit: () => void }) {
  const today = useToday();
  const p = s.profile;
  const age = p.birthDate ? ageOn(p.birthDate, today) : null;
  const empty = !p.name && !p.birthDate && !p.sex && p.heightCm === null;

  const facts = [
    age !== null ? `${age} yrs` : null,
    p.sex ? (p.sex === "male" ? "Male" : "Female") : null,
    p.heightCm !== null ? `${fmtNum(p.heightCm, 1)} cm · ${cmToFtIn(p.heightCm)}` : null,
  ].filter(Boolean);

  return (
    <Card className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-24 h-56 w-56 rounded-full bg-rose/15 blur-3xl" />
      <div className="relative flex items-center gap-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose to-plum text-lg font-black uppercase text-peach shadow-lg sm:h-16 sm:w-16 sm:text-xl">
          {p.name ? initials(p.name) : <User className="h-6 w-6" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className={cn("truncate text-xl font-bold tracking-tight", p.name ? "text-ink" : "text-muted")}>{p.name ?? "Your name"}</h2>
          {username && <p className="truncate text-sm text-muted">@{username}</p>}
          <p className="tnum mt-0.5 truncate text-sm text-muted">
            {facts.length > 0 ? facts.join(" · ") : "No details yet"}
          </p>
        </div>
        <Button variant={empty ? "primary" : "secondary"} size="sm" onClick={onEdit} aria-label="Edit personal details">
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          {empty ? "Add" : "Edit"}
        </Button>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ body & goals

const PHASE_LABEL = { cut: "Cut", maintain: "Maintain", gain: "Gain" } as const;

function BodyGoalsCard({ s, onEdit }: { s: Settings; onEdit: () => void }) {
  const latest = useLatestBodyweight();
  const today = useToday();
  const unit = s.weightUnit;
  const g = s.goals;
  const toGo = latest && g.bodyweightKg !== null ? g.bodyweightKg - latest.weightKg : null;
  const kgPerWeek = latest && g.weeklyRatePct !== null ? (latest.weightKg * g.weeklyRatePct) / 100 : null;
  // Only meaningful when the rate points towards the goal.
  const weeksToGoal = toGo !== null && kgPerWeek && Math.sign(toGo) === Math.sign(kgPerWeek) ? Math.abs(toGo / kgPerWeek) : null;
  const ago = latest ? daysBetween(latest.dateKey, today) : null;

  const projection: string[] = [];
  if (toGo !== null) {
    projection.push(Math.abs(toGo) < 0.05 ? "At goal" : `${fmtNum(Math.abs(kgTo(toGo, unit)), 1)} ${unit} to ${toGo < 0 ? "lose" : "gain"}`);
    if (weeksToGoal !== null && Math.abs(toGo) >= 0.05) projection.push(`~${fmtNum(weeksToGoal, 0)} wk`);
  }
  if (kgPerWeek !== null) projection.push(`${kgPerWeek > 0 ? "+" : "−"}${fmtNum(Math.abs(kgTo(kgPerWeek, unit)), 2)} ${unit}/wk`);

  return (
    <Card className="h-full">
      <CardTitle
        action={
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label="Edit goals">
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Edit
          </Button>
        }
      >
        Bodyweight
      </CardTitle>

      {latest === undefined ? (
        <Skeleton className="h-9 w-32" />
      ) : latest === null ? (
        <div>
          <p className="text-lg font-semibold text-muted">No weigh-ins</p>
          <Link href="/progress" className="-my-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peach hover:underline">
            Log one <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="flex items-baseline gap-2">
          <p className="tnum text-3xl font-bold tracking-tight text-ink">{fmtWeight(latest.weightKg, unit, 1)}</p>
          <p className="text-xs text-muted">
            {ago === 0 ? "Today" : ago !== null && ago > 0 ? `${ago}d ago` : formatDateKey(latest.dateKey)}
          </p>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line/50 pt-4">
        <div className="min-w-0">
          <dt className="text-xs text-muted">Goal</dt>
          <dd className={cn("tnum mt-0.5 truncate font-semibold", g.bodyweightKg === null ? "text-sm text-muted/70" : "text-ink")}>
            {g.bodyweightKg === null ? "Not set" : fmtWeight(g.bodyweightKg, unit, 1)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted">Phase</dt>
          <dd className="mt-0.5">
            {g.phase ? <Badge tone={g.phase === "cut" ? "info" : g.phase === "gain" ? "good" : "neutral"}>{PHASE_LABEL[g.phase]}</Badge> : <span className="text-sm text-muted/70">Not set</span>}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted">Weekly rate</dt>
          <dd className={cn("tnum mt-0.5 truncate font-semibold", g.weeklyRatePct === null ? "text-sm text-muted/70" : "text-ink")}>
            {g.weeklyRatePct === null ? (g.phase === "maintain" ? "Hold" : "Not set") : `${g.weeklyRatePct > 0 ? "+" : "−"}${fmtNum(Math.abs(g.weeklyRatePct), 2)}%`}
          </dd>
        </div>
      </dl>

      {projection.length > 0 && <p className="tnum mt-3 text-xs text-muted">{projection.join(" · ")}</p>}
    </Card>
  );
}

// ------------------------------------------------------------------ training

function TrainingCard({ s }: { s: Settings }) {
  const program = useActiveProgram();
  return (
    <Card className="flex h-full flex-col">
      <CardTitle>Training</CardTitle>
      {program === undefined ? (
        <Skeleton className="h-20" />
      ) : program === null ? (
        <Link href="/training/program" className="group flex min-h-11 items-center justify-between gap-3 rounded-xl border border-dashed border-line px-3 py-2.5 text-sm text-muted hover:border-muted/60">
          No active programme
          <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      ) : (
        <ProgramSummary program={program} />
      )}

      <Link
        href="/profile/settings#rest"
        className="group -mx-2 mt-auto flex min-h-11 items-center gap-3 rounded-xl px-2 pt-3 text-sm transition-colors hover:bg-white/5"
      >
        <Timer className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <span className="text-muted">Rest</span>
        <span className="tnum ml-auto font-semibold text-ink" title="Main · compound · isolation">
          {mmss(s.rest.mainSec)} <span className="text-muted/60">·</span> {mmss(s.rest.compoundSec)} <span className="text-muted/60">·</span> {mmss(s.rest.isolationSec)}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </Card>
  );
}

function ProgramSummary({ program }: { program: Program }) {
  const today = useToday();
  const week = programWeek(program.startDate, today);
  const liftDays = program.days.filter((d) => d.kind === "lift").length;
  const finished = week !== null && week > program.weeks;
  const isCalibration = week !== null && program.calibrationWeeks.includes(week);
  const isDeload = week === program.deloadWeek;

  return (
    <Link href="/training/program" className="group block rounded-xl outline-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink group-hover:text-peach">{program.name}</p>
          <p className="tnum mt-0.5 text-xs text-muted">
            {liftDays} lifting / {program.days.length}-day rotation
          </p>
        </div>
        <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-peach" aria-hidden />
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <p className="text-sm text-ink">
            {week === null ? (
              <>Starts {formatDateKey(program.startDate)}</>
            ) : finished ? (
              <>Complete <span className="text-muted">· {program.weeks} wk</span></>
            ) : (
              <>Week <span className="tnum font-bold">{week}</span> <span className="text-muted">of {program.weeks}</span></>
            )}
          </p>
          <div className="flex gap-1">
            {isCalibration && !finished && <Badge tone="info">Calibration</Badge>}
            {isDeload && <Badge tone="warn">Deload</Badge>}
          </div>
        </div>
        <ProgressBar value={week === null ? 0 : Math.min(week, program.weeks)} max={program.weeks} />
      </div>
    </Link>
  );
}

// ------------------------------------------------------------------ nutrition

function NutritionCard({ s, onEdit }: { s: Settings; onEdit: () => void }) {
  const set = hasAnyTarget(s.nutritionTargets);
  return (
    <Card>
      <CardTitle
        action={
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={set ? "Edit nutrition targets" : "Set nutrition targets"}>
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            {set ? "Edit" : "Set"}
          </Button>
        }
      >
        Daily targets
      </CardTitle>
      <NutritionTargetsSummary targets={s.nutritionTargets} />
    </Card>
  );
}

// ------------------------------------------------------------------ more

const rowClass = "group flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/5";

function RowIcon({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach">
      <Icon className="h-4 w-4" aria-hidden />
    </span>
  );
}

function RowText({ title, value }: { title: string; value?: React.ReactNode }) {
  return (
    <>
      <span className="shrink-0 text-sm font-semibold text-ink">{title}</span>
      <span className="tnum min-w-0 flex-1 truncate text-right text-sm text-muted">{value}</span>
    </>
  );
}

const chevron = <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />;

function MoreCard({ s, username, onOpen }: { s: Settings; username: string | null; onOpen: (id: SheetId) => void }) {
  const [sharing, setSharing] = React.useState(false);

  // /profile#sharing (from People) opens the sharing panel.
  React.useEffect(() => {
    const check = () => {
      if (window.location.hash !== "#sharing") return;
      setSharing(true);
      setTimeout(() => document.getElementById("sharing")?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);

  return (
    <Card className="p-1.5 sm:p-2">
      <ul className="divide-y divide-line/40">
        <li id="sharing" className="scroll-mt-24">
          <button type="button" className={rowClass} onClick={() => setSharing((v) => !v)} aria-expanded={sharing} aria-controls="sharing-panel">
            <RowIcon icon={Share2} />
            <RowText title="Sharing" value={username ? `@${username}` : undefined} />
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform duration-200", sharing && "rotate-180")} aria-hidden />
          </button>
          <div id="sharing-panel">
            <Collapse open={sharing}>
              {/* The social card's own chrome and title are dropped: this row is its header. */}
              <SharingSettings className="border-0 bg-transparent px-3 pb-4 pt-1 sm:px-3 sm:pb-4 sm:pt-1 [&>div:first-child]:hidden" />
            </Collapse>
          </div>
        </li>
        <li>
          <Link href="/people" className={rowClass}>
            <RowIcon icon={Users} />
            <RowText title="People" />
            {chevron}
          </Link>
        </li>
        <li>
          <button type="button" className={rowClass} onClick={() => onOpen("safety")}>
            <RowIcon icon={ShieldCheck} />
            <RowText title="Health & safety" value={safetySummary(s)} />
            {chevron}
          </button>
        </li>
        <li>
          <button type="button" className={rowClass} onClick={() => onOpen("gym")}>
            <RowIcon icon={Dumbbell} />
            <RowText title="Gym inventory" value={gymSummary(s)} />
            {chevron}
          </button>
        </li>
        <li>
          <Link href="/profile/settings" className={rowClass}>
            <RowIcon icon={Settings2} />
            <RowText title="Settings" />
            {chevron}
          </Link>
        </li>
        <li className={cn(rowClass, "relative")}>
          {/* Stretched link: the sync status is its own link, so it sits above instead of inside. */}
          <RowIcon icon={Database} />
          <Link href="/profile/data" className="min-w-0 flex-1 truncate text-sm font-semibold text-ink after:absolute after:inset-0 after:rounded-xl">
            Data &amp; backup
          </Link>
          <span className="relative z-10 min-w-0 shrink text-sm"><SyncIndicator /></span>
          {chevron}
        </li>
      </ul>
    </Card>
  );
}
