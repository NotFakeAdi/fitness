"use client";
import { PageHeader } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import { TodayWorkoutCard, WeeklyConsistencyCard } from "@/features/training/home-cards";
import { NutritionTodayCard } from "@/features/food/home-cards";
import { BodyweightCard, QuickLogActions } from "@/features/progress/home-cards";
import { HealthTodayStrip } from "@/features/health/home-strip";

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Home: today's workout (it carries the programme week and deload/calibration badges), today's food,
 * quick logging, then this week. Strength highlights, training notes, cardio and recent activity
 * live on Training and Progress.
 */
export default function HomePage() {
  const today = useToday();
  const settings = useSettings();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: settings?.timezone ?? "Asia/Kolkata" }).format(new Date()));
  const name = settings?.profile.name;

  return (
    <div>
      <PageHeader
        title={`${greeting(hour)}${name ? `, ${name}` : ""}`}
        subtitle={formatDateKey(today, { weekday: "long", day: "numeric", month: "long" })}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <TodayWorkoutCard className="h-full bg-elevated" />
        <NutritionTodayCard />
      </div>

      <HealthTodayStrip className="mt-4" />

      <QuickLogActions className="mt-4" />

      <section className="mt-8" aria-labelledby="week-heading">
        <h2 id="week-heading" className="mb-3 text-lg font-semibold tracking-tight text-ink">This week</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <WeeklyConsistencyCard />
          <BodyweightCard />
        </div>
      </section>
    </div>
  );
}
