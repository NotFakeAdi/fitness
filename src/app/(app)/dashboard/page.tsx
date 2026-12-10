"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Badge, PageHeader } from "@/components/ui";
import { getDb } from "@/lib/db";
import { useSettings, useToday } from "@/lib/settings";
import { formatDateKey, programWeek } from "@/lib/time";
import {
  StrengthHighlightsCard, TodayWorkoutCard, TrainingWarningsCard, WeeklyConsistencyCard,
} from "@/features/training/home-cards";
import { NutritionTodayCard } from "@/features/food/home-cards";
import { BodyweightCard, QuickLogActions, RecentActivityCard, RecentCardioCard } from "@/features/progress/home-cards";

function greeting(hour: number) {
  if (hour < 5) return "Late session";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const today = useToday();
  const settings = useSettings();
  const program = useLiveQuery(() => getDb().programs.filter((p) => p.active && !p.deletedAt).first(), []);
  const week = program ? programWeek(program.startDate, today) : null;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: settings?.timezone ?? "Asia/Kolkata" }).format(new Date()));
  const name = settings?.profile.name;

  return (
    <div>
      <PageHeader
        title={`${greeting(hour)}${name ? `, ${name}` : ""}`}
        subtitle={formatDateKey(today, { weekday: "long", day: "numeric", month: "long" })}
        actions={
          program && week !== null ? (
            <div className="flex flex-wrap gap-2">
              {program.calibrationWeeks.includes(week) && <Badge tone="info">Calibration week</Badge>}
              {week === program.deloadWeek && <Badge tone="warn">Deload week</Badge>}
              <Badge tone="accent">{program.name} · Week {Math.min(week, program.weeks)} of {program.weeks}</Badge>
            </div>
          ) : null
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <TodayWorkoutCard className="h-full bg-elevated" />
        <NutritionTodayCard />
      </div>
      <section className="mt-8" aria-labelledby="week-heading">
        <h2 id="week-heading" className="mb-4 text-2xl font-bold tracking-tight">This week</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <WeeklyConsistencyCard />
          <BodyweightCard />
          <StrengthHighlightsCard />
        </div>
      </section>
      <div className="mt-6 space-y-5">
        <QuickLogActions />
        <TrainingWarningsCard />
        <div className="grid gap-4 md:grid-cols-2"><RecentCardioCard /><RecentActivityCard /></div>
      </div>
    </div>
  );
}

