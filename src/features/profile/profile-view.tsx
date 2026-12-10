"use client";
import * as React from "react";
import Link from "next/link";
import {
  ArrowRight, CalendarDays, ChevronRight, Database, Dumbbell, Pencil, Scale, Settings2, Target, User, Users, UtensilsCrossed,
} from "lucide-react";
import { Badge, Button, Card, CardTitle, FadeIn, PageHeader, ProgressBar, Skeleton, buttonClass } from "@/components/ui";
import { SyncIndicator } from "@/components/shell/sync-indicator";
import { useSettings, useToday } from "@/lib/settings";
import { daysBetween, formatDateKey, programWeek } from "@/lib/time";
import { fmtNum, fmtWeight, kgTo } from "@/lib/units";
import type { Program, Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { ageOn, cmToFtIn, mmss, useActiveProgram, useLatestBodyweight } from "./hooks";
import { GoalsSheet, ProfileSheet } from "./profile-sheets";
import { NutritionTargetsSheet, NutritionTargetsSummary, hasAnyTarget } from "./nutrition-targets-sheet";
import { GymInventoryCard, HealthSafetyCard } from "./safety-cards";
import { SavedIndicator } from "./save";
import { SignOutButton } from "@/features/data/sync-card";
import { useSyncStatus } from "@/lib/sync";
import { SharingSettings } from "@/features/social/sharing-settings";

export function ProfileView() {
  const s = useSettings();
  const sync = useSyncStatus();
  const [sheet, setSheet] = React.useState<null | "profile" | "goals" | "nutrition">(null);
  const close = (v: boolean) => { if (!v) setSheet(null); };

  if (!s) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-40" />
        <div className="grid gap-5 md:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Profile"
        subtitle="You, your goals and the rules you train by."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/people" className={buttonClass("secondary", "md")}>
              <Users className="h-4 w-4" aria-hidden />
              People
            </Link>
            <Link href="/profile/settings" className={buttonClass("secondary", "md")}>
              <Settings2 className="h-4 w-4" aria-hidden />
              Settings
            </Link>
            {sync.configured && sync.userId ? <SignOutButton s={sync} /> : null}
          </div>
        }
      />

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <FadeIn className="min-w-0 lg:col-span-2">
          <PersonCard s={s} onEdit={() => setSheet("profile")} />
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
        <FadeIn delay={0.16} className="min-w-0">
          <HealthSafetyCard />
        </FadeIn>
        <FadeIn delay={0.2} className="min-w-0">
          <GymInventoryCard />
        </FadeIn>
        <FadeIn delay={0.24} className="min-w-0 lg:col-span-2">
          <div id="sharing" className="scroll-mt-24">
            <SharingSettings />
          </div>
        </FadeIn>
        <FadeIn delay={0.28} className="min-w-0 lg:col-span-2">
          <LinksCard />
        </FadeIn>
      </div>

      <ProfileSheet open={sheet === "profile"} onOpenChange={close} />
      <GoalsSheet open={sheet === "goals"} onOpenChange={close} />
      <NutritionTargetsSheet open={sheet === "nutrition"} onOpenChange={close} />
      <SavedIndicator />
    </>
  );
}

// ------------------------------------------------------------------ person

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "");
}

function PersonCard({ s, onEdit }: { s: Settings; onEdit: () => void }) {
  const today = useToday();
  const p = s.profile;
  const age = p.birthDate ? ageOn(p.birthDate, today) : null;
  const empty = !p.name && !p.birthDate && !p.sex && p.heightCm === null;

  const facts: { label: string; value: React.ReactNode }[] = [
    { label: "Age", value: age !== null ? <span className="tnum">{age}</span> : null },
    { label: "Born", value: p.birthDate ? formatDateKey(p.birthDate, { day: "numeric", month: "short", year: "numeric" }) : null },
    { label: "Sex", value: p.sex ? (p.sex === "male" ? "Male" : "Female") : null },
    {
      label: "Height",
      value: p.heightCm !== null ? (
        <span className="tnum">
          {fmtNum(p.heightCm, 1)} cm <span className="text-xs font-medium text-muted">· {cmToFtIn(p.heightCm)}</span>
        </span>
      ) : null,
    },
  ];

  return (
    <Card className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-24 h-56 w-56 rounded-full bg-rose/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose to-plum text-xl font-black uppercase text-peach shadow-lg">
          {p.name ? initials(p.name) : <User className="h-7 w-7" aria-hidden />}
        </div>
        <div className="min-w-[10rem] flex-1">
          <h2 className={cn("break-words text-xl font-bold tracking-tight", p.name ? "text-ink" : "text-muted")}>{p.name ?? "Add your name"}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {empty ? "Nothing filled in yet. Only you can add these details." : "Personal details"}
          </p>
        </div>
        <Button variant={empty ? "primary" : "secondary"} size="sm" onClick={onEdit} className="max-[420px]:w-full">
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          {empty ? "Fill in" : "Edit"}
        </Button>
      </div>

      <dl className="relative mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-xs text-muted">{f.label}</dt>
            <dd className="mt-0.5 truncate">
              {f.value !== null ? (
                <span className="text-base font-semibold text-ink">{f.value}</span>
              ) : (
                <button type="button" onClick={onEdit} className="text-sm text-muted/70 underline-offset-4 hover:text-ink hover:underline">
                  Not set
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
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

  return (
    <Card className="h-full">
      <CardTitle
        action={
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label="Edit goals">
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Goals
          </Button>
        }
      >
        Bodyweight &amp; goals
      </CardTitle>

      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Scale className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-xs text-muted">Current bodyweight</p>
          {latest === undefined ? (
            <Skeleton className="mt-1 h-7 w-28" />
          ) : latest === null ? (
            <>
              <p className="mt-0.5 text-lg font-semibold text-muted">No weigh-ins yet</p>
              <Link href="/progress" className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-peach hover:underline">
                Log one in Progress <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            </>
          ) : (
            <>
              <p className="tnum mt-0.5 text-2xl font-bold tracking-tight text-ink">{fmtWeight(latest.weightKg, unit, 1)}</p>
              <p className="text-xs text-muted">
                {formatDateKey(latest.dateKey)}
                {ago !== null && ago > 0 && ` · ${ago} day${ago === 1 ? "" : "s"} ago`}
                {ago === 0 && " · today"}
              </p>
            </>
          )}
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line/60 pt-4">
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

      {(toGo !== null || kgPerWeek !== null) && (
        <div className="mt-4 space-y-1 rounded-xl bg-bg/40 px-3 py-2.5 text-xs text-muted">
          {toGo !== null && (
            <p>
              {Math.abs(toGo) < 0.05 ? "At your goal." : (
                <>
                  <span className="tnum font-semibold text-ink">{fmtNum(Math.abs(kgTo(toGo, unit)), 1)} {unit}</span> {toGo < 0 ? "to lose" : "to gain"} to reach your goal
                  {weeksToGoal !== null && <> · about <span className="tnum font-semibold text-ink">{fmtNum(weeksToGoal, 0)}</span> weeks at your target rate</>}.
                </>
              )}
            </p>
          )}
          {kgPerWeek !== null && (
            <p>
              Target rate ≈ <span className="tnum font-semibold text-ink">{kgPerWeek > 0 ? "+" : "−"}{fmtNum(Math.abs(kgTo(kgPerWeek, unit)), 2)} {unit}</span> per week.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ training

function TrainingCard({ s }: { s: Settings }) {
  const program = useActiveProgram();
  return (
    <Card className="h-full">
      <CardTitle action={<Dumbbell className="h-4 w-4 text-muted" aria-hidden />}>Training</CardTitle>
      {program === undefined ? (
        <Skeleton className="h-24" />
      ) : program === null ? (
        <div className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">
          No active programme.{" "}
          <Link href="/training/program" className="font-semibold text-peach hover:underline">Open programmes</Link>
        </div>
      ) : (
        <ProgramSummary program={program} />
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line/60 pt-4 text-center">
        {([
          ["Main lifts", s.rest.mainSec],
          ["Compound", s.rest.compoundSec],
          ["Isolation", s.rest.isolationSec],
        ] as const).map(([label, sec]) => (
          <div key={label} className="min-w-0 rounded-xl bg-bg/40 px-1 py-2">
            <dt className="truncate text-[11px] text-muted">{label} rest</dt>
            <dd className="tnum mt-0.5 font-semibold text-ink">{mmss(sec)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone={s.training.showRirInput ? "accent" : "neutral"}>RIR input {s.training.showRirInput ? "on" : "off"}</Badge>
        <Badge tone={s.training.showPrevious ? "accent" : "neutral"}>Previous performance {s.training.showPrevious ? "on" : "off"}</Badge>
        <Link href="/profile/settings#rest" className="ml-auto text-xs font-semibold text-peach hover:underline">Change</Link>
      </div>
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
    <div>
      <Link href="/training/program" className="group flex items-start justify-between gap-3 rounded-xl outline-none">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink group-hover:text-peach">{program.name}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            Started {formatDateKey(program.startDate, { day: "numeric", month: "short", year: "numeric" })}
          </p>
        </div>
        <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-peach" aria-hidden />
      </Link>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <p className="text-sm text-ink">
            {week === null ? (
              <>Starts {formatDateKey(program.startDate)}</>
            ) : finished ? (
              <>Block complete <span className="text-muted">({program.weeks} weeks)</span></>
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
      <p className="mt-3 text-xs text-muted">
        <span className="tnum font-semibold text-ink">{liftDays}</span> lifting days per{" "}
        <span className="tnum">{program.days.length}</span>-day rotation
        {program.days.length > liftDays && <> · {program.days.length - liftDays} rest day{program.days.length - liftDays === 1 ? "" : "s"}</>}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ nutrition

function NutritionCard({ s, onEdit }: { s: Settings; onEdit: () => void }) {
  const set = hasAnyTarget(s.nutritionTargets);
  return (
    <Card>
      <CardTitle
        action={
          <Button variant={set ? "ghost" : "secondary"} size="sm" onClick={onEdit}>
            <Target className="h-3.5 w-3.5" aria-hidden />
            {set ? "Edit" : "Set targets"}
          </Button>
        }
      >
        Nutrition targets
      </CardTitle>
      {set ? (
        <NutritionTargetsSummary targets={s.nutritionTargets} />
      ) : (
        <div className="flex items-center gap-3 text-sm text-muted">
          <UtensilsCrossed className="h-5 w-5 shrink-0" aria-hidden />
          <p><span className="font-semibold text-ink">Not set.</span> Add daily calories, protein, carbs, fat or fibre whenever you have them.</p>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ links

function LinksCard() {
  const links = [
    { href: "/profile/settings", icon: Settings2, title: "Settings", body: "Units, timezone, rest timer, notifications, motion" },
    { href: "/profile/data", icon: Database, title: "Data & backup", body: "Backups and sync" },
    { href: "/people", icon: Users, title: "People", body: "Friends who share their training with you" },
  ];
  return (
    <Card className="p-2 sm:p-2">
      <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="group flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-white/5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><l.icon className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{l.title}</span>
                <span className="block text-xs text-muted">{l.body}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 border-t border-line/60 px-3 pb-1 pt-2 text-xs text-muted">
        <span>Account &amp; sync</span>
        <SyncIndicator />
      </div>
    </Card>
  );
}
