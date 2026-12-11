"use client";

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
      <header className="mb-5 lg:mb-8">
        <p className="mb-1 text-xs font-medium text-muted sm:text-sm">
          {formatDateKey(today, { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight text-ink sm:text-[2.5rem]">
          {greeting(hour)}{name ? `, ${name}` : ""}
        </h1>
      </header>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,0.77fr)_minmax(0,0.78fr)_minmax(0,1fr)]">
        <h2 id="today-heading" className="sr-only font-bold tracking-tight lg:not-sr-only lg:col-span-3 lg:row-start-1 lg:text-xl">Today</h2>
        <TodayWorkoutCard className="bg-sheet lg:col-start-1 lg:col-span-2 lg:row-start-2 lg:min-h-[14.875rem]" />
        <QuickLogActions layout="dashboard" className="lg:col-start-3 lg:row-start-4 lg:self-start" />
        <NutritionTodayCard className="lg:col-start-3 lg:row-start-2" />
        <HealthTodayStrip className="lg:col-span-3 lg:row-start-5" />
        <h2 id="week-heading" className="mt-1 text-lg font-bold tracking-tight lg:col-span-3 lg:row-start-3 lg:mt-4 lg:text-xl">This week</h2>
        <WeeklyConsistencyCard className="lg:col-start-1 lg:row-start-4" />
        <BodyweightCard className="lg:col-start-2 lg:row-start-4" />
      </div>
    </div>
  );
}
