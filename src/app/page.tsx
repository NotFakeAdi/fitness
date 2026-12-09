"use client";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Apple, Dumbbell, LineChart, User, ArrowRight } from "lucide-react";
import { Badge, Card, FadeIn, PageHeader, ProgressBar } from "@/components/ui";
import { getDb } from "@/lib/db";
import { useToday } from "@/lib/settings";
import { formatDateKey, programWeek } from "@/lib/time";

const SECTIONS = [
  { href: "/training", label: "Training", body: "Today's session, programme, history and the exercise library.", icon: Dumbbell },
  { href: "/food", label: "Food", body: "Your own foods, quick add, saved meals and the daily diary.", icon: Apple },
  { href: "/progress", label: "Progress", body: "Strength, bodyweight, measurements, cardio, recovery and reports.", icon: LineChart },
  { href: "/profile", label: "Profile", body: "Goals, nutrition targets, settings, data and backup.", icon: User },
];

export default function HomePage() {
  const today = useToday();
  const program = useLiveQuery(() => getDb().programs.filter((p) => p.active && !p.deletedAt).first(), []);
  const week = program ? programWeek(program.startDate, today) : null;

  return (
    <div>
      <PageHeader title="Home" subtitle={formatDateKey(today, { weekday: "long", day: "numeric", month: "long" })} />

      {program && (
        <FadeIn>
          <Card className="mb-5 bg-gradient-to-br from-plum/70 to-surface">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Current block</p>
                <p className="mt-1 text-xl font-bold">{program.name}</p>
                <p className="mt-1 text-sm text-muted">
                  Started {formatDateKey(program.startDate, { day: "numeric", month: "short", year: "numeric" })} · {program.days.filter((d) => d.kind === "lift").length} lifting days + active rest
                </p>
              </div>
              {week !== null && (
                <div className="flex flex-wrap gap-2">
                  {program.calibrationWeeks.includes(week) && <Badge tone="info">Calibration week</Badge>}
                  {week === program.deloadWeek && <Badge tone="warn">Deload week</Badge>}
                  <Badge tone="accent">Week {Math.min(week, program.weeks)} of {program.weeks}</Badge>
                </div>
              )}
            </div>
            {week !== null && <ProgressBar className="mt-4" value={Math.min(week, program.weeks)} max={program.weeks} />}
          </Card>
        </FadeIn>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {SECTIONS.map((s, i) => (
          <FadeIn key={s.href} delay={0.04 * i}>
            <Link href={s.href} className="block h-full">
              <Card interactive className="group h-full">
                <div className="flex items-start gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-elevated text-peach">
                    <s.icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-semibold">
                      {s.label}
                      <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" />
                    </p>
                    <p className="mt-1 text-sm text-muted">{s.body}</p>
                  </div>
                </div>
              </Card>
            </Link>
          </FadeIn>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted">The full dashboard (today&apos;s workout, nutrition, weight trend, strength highlights) is added here once each module is finished.</p>
    </div>
  );
}
