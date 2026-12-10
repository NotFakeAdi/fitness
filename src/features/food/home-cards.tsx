"use client";
import Link from "next/link";
import { Apple, ChevronRight, Plus } from "lucide-react";
import { buttonClass, Card, CardTitle, ProgressBar, Skeleton } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { fmtNum } from "@/lib/units";
import { fmtMacro, MACRO_LABEL } from "@/lib/food/foods";
import type { MacroKey } from "@/lib/food/totals";
import { UnknownNote } from "./parts";
import { useDayNutrition } from "./hooks";

const MACROS: MacroKey[] = ["protein", "carbs", "fat", "fiber"];

/** Home dashboard: today's totals from real entries; target progress only for targets that are set. */
export function NutritionTodayCard({ className }: { className?: string }) {
  const settings = useSettings();
  const today = useToday();
  const day = useDayNutrition(today);
  const t = settings?.nutritionTargets;
  const kcal = day.totals.calories;
  const kcalTarget = t?.calories ?? null;

  return (
    <Card className={className}>
      <CardTitle action={<Link href="/food" className="flex items-center gap-0.5 text-xs font-semibold text-muted hover:text-ink">Diary <ChevronRight className="h-3.5 w-3.5" /></Link>}>
        Nutrition today
      </CardTitle>
      {day.loading || !settings ? (
        <Skeleton className="h-28" />
      ) : day.count === 0 ? (
        <div className="flex flex-col items-center py-4 text-center">
          <Apple className="mb-2 h-7 w-7 text-muted" />
          <p className="font-semibold">Nothing logged today</p>
          <p className="mt-0.5 text-sm text-muted">Totals appear here once you log food.</p>
          <Link href="/food" className={buttonClass("primary", "sm", "mt-3")}><Plus className="h-4 w-4" /> Log food</Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="tnum"><strong className="text-4xl">{fmtNum(kcal, 0)}</strong><span className="ml-2 text-sm text-muted">{kcalTarget !== null && "/ " + fmtNum(kcalTarget, 0)} kcal</span></p>
            {kcalTarget !== null && <ProgressBar className="mt-3" value={kcal ?? 0} max={kcalTarget} />}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {MACROS.map((k) => {
              const v = day.totals[k];
              const target = t?.[k] ?? null;
              return (
                <div key={k}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-muted">{MACRO_LABEL[k]}</span>
                    <span className="tnum">
                      <span className="font-semibold">{fmtMacro(k, v)}</span>
                      <span className="text-muted">{target !== null ? ` / ${fmtNum(target, 0)} g` : v !== null ? " g" : ""}</span>
                    </span>
                  </div>
                  {target !== null && <ProgressBar tone="good" className="mt-1 h-1" value={v ?? 0} max={target} />}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {day.count > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span>{day.count} {day.count === 1 ? "entry" : "entries"}</span>
          {day.unknown.calories > 0 && <UnknownNote n={day.unknown.calories} />}
          {t && !Object.values(t).some((v) => v !== null) && <Link href="/food" className="ml-auto font-semibold text-peach hover:underline">Set targets</Link>}
        </div>
      )}
    </Card>
  );
}
