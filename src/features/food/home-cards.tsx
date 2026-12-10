"use client";
import Link from "next/link";
import { Apple, ChevronRight, Plus } from "lucide-react";
import { buttonClass, Card, CardTitle, ProgressBar, Skeleton } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { fmtNum } from "@/lib/units";
import { fmtMacro, MACRO_LABEL } from "@/lib/food/foods";
import type { MacroKey } from "@/lib/food/totals";
import { UnknownNote } from "./parts";
import { hasTargets } from "./targets-sheet";
import { useDayNutrition } from "./hooks";

const MACROS: MacroKey[] = ["protein", "carbs", "fat"];

/** Home dashboard: today's totals from real entries; target progress only for targets that are set. */
export function NutritionTodayCard({ className }: { className?: string }) {
  const settings = useSettings();
  const today = useToday();
  const day = useDayNutrition(today);
  const t = settings?.nutritionTargets;
  const kcal = day.totals.calories;
  const kcalTarget = t?.calories ?? null;

  const showSetTargets = !!settings && !hasTargets(t);

  return (
    <Card className={className}>
      <CardTitle action={<Link href="/food" className="-my-2 -mr-2 flex min-h-10 items-center gap-0.5 rounded-lg px-2 text-xs font-semibold text-muted transition-colors hover:text-ink">Diary <ChevronRight className="h-3.5 w-3.5" /></Link>}>
        Nutrition
      </CardTitle>
      {day.loading || !settings ? (
        <Skeleton className="h-20" />
      ) : day.count === 0 ? (
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-muted"><Apple className="h-5 w-5" /></span>
          <p className="min-w-0 flex-1 text-sm text-muted">Nothing logged today</p>
          <Link href="/food" className={buttonClass("secondary", "sm", "h-10 shrink-0")}><Plus className="h-4 w-4" /> Add food</Link>
        </div>
      ) : (
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="tnum min-w-0">
              <strong className="text-3xl font-bold tracking-tight">{fmtNum(kcal, 0)}</strong>
              <span className="ml-1.5 text-sm text-muted">{kcalTarget !== null && "/ " + fmtNum(kcalTarget, 0)} kcal</span>
            </p>
            {kcalTarget !== null && kcal !== null && (
              <span className="tnum shrink-0 text-xs text-muted">
                <span className={kcal > kcalTarget ? "font-semibold text-warn" : "font-semibold text-ink"}>{fmtNum(Math.abs(kcalTarget - kcal), 0)}</span> {kcal > kcalTarget ? "over" : "left"}
              </span>
            )}
          </div>
          {kcalTarget !== null && <ProgressBar className="mt-2.5" value={kcal ?? 0} max={kcalTarget} />}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {MACROS.map((k) => {
              const v = day.totals[k];
              const target = t?.[k] ?? null;
              return (
                <span key={k} className="tnum whitespace-nowrap">
                  <span className="text-muted">{MACRO_LABEL[k]}</span>{" "}
                  <span className="font-semibold text-ink">{fmtMacro(k, v)}</span>
                  <span className="text-muted">{target !== null ? `/${fmtNum(target, 0)}` : ""}{v !== null || target !== null ? " g" : ""}</span>
                </span>
              );
            })}
            <UnknownNote n={day.unknown.calories} />
          </div>
        </div>
      )}
      {showSetTargets && (
        <Link href="/food" className="-mb-2 mt-1 inline-flex min-h-10 items-center text-xs font-semibold text-peach hover:underline">Set targets</Link>
      )}
    </Card>
  );
}
