"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Badge, FadeIn, PageHeader } from "@/components/ui";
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

      <FadeIn>
        <QuickLogActions className="mb-5" />
      </FadeIn>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2 lg:gap-5">
          <FadeIn delay={0.03}><TodayWorkoutCard /></FadeIn>
          <div className="grid gap-4 md:grid-cols-2 lg:gap-5">
            <FadeIn delay={0.06}><NutritionTodayCard className="h-full" /></FadeIn>
            <FadeIn delay={0.08}><BodyweightCard className="h-full" /></FadeIn>
          </div>
          <FadeIn delay={0.1}><StrengthHighlightsCard /></FadeIn>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <FadeIn delay={0.05}><TrainingWarningsCard /></FadeIn>
          <FadeIn delay={0.07}><WeeklyConsistencyCard /></FadeIn>
          <FadeIn delay={0.09}><RecentCardioCard /></FadeIn>
          <FadeIn delay={0.11}><RecentActivityCard /></FadeIn>
        </div>
      </div>
    </div>
  );
}
