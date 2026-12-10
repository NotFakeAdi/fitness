"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Search, Zap } from "lucide-react";
import { Button, Card, CardTitle, EmptyState, PageHeader, Segmented, Sheet, Skeleton, toast } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, todayKey } from "@/lib/time";
import type { DateKey, Food, FoodEntry, ID, SavedMeal } from "@/lib/types";
import { groupLabels } from "@/lib/food/diary";
import { NutritionSummary } from "./nutrition-summary";
import { EntryList } from "./entry-list";
import { DateNav } from "./date-nav";
import { WeekCard } from "./week-card";
import { FoodSearch } from "./food-search";
import { LogFoodSheet, type LogTarget } from "./log-food-sheet";
import { QuickAddSheet } from "./quick-add-sheet";
import { FoodFormSheet } from "./food-form-sheet";
import { LogMealSheet } from "./log-meal-sheet";
import { MealFormSheet } from "./meal-form-sheet";
import { FoodHistorySheet } from "./food-history-sheet";
import { TargetsSheet } from "./targets-sheet";
import { Staples } from "./staples";
import { FoodNav } from "./food-nav";
import { useDayNutrition, useFoodMap } from "./hooks";

const isDateKey = (s: string | null): s is DateKey => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Daily food diary: totals, entries, week view, and the fast logging panel. */
export function DiaryView() {
  const settings = useSettings();
  const tz = settings?.timezone ?? DEFAULT_TZ;
  const today = todayKey(tz);
  const params = useSearchParams();
  const router = useRouter();
  const qd = params.get("date");
  const date = isDateKey(qd) ? qd : today;
  const setDate = (k: DateKey) => router.replace(k === today ? "/food" : `/food?date=${k}`, { scroll: false });

  const day = useDayNutrition(date);
  const foods = useFoodMap();
  const labels = groupLabels(day.entries);
  const [mode, setMode] = React.useState<"time" | "label">("time");
  const grouped = mode === "label" && labels.length > 0;

  // sheets
  const [logOpen, setLogOpen] = React.useState(false);
  const [logTarget, setLogTarget] = React.useState<LogTarget | null>(null);
  const [quick, setQuick] = React.useState<{ open: boolean; entry: FoodEntry | null }>({ open: false, entry: null });
  const [foodForm, setFoodForm] = React.useState<{ open: boolean; name: string }>({ open: false, name: "" });
  const [mealLog, setMealLog] = React.useState<{ open: boolean; meal: SavedMeal | null }>({ open: false, meal: null });
  const [mealForm, setMealForm] = React.useState<{ open: boolean; items: { foodId: ID; quantity: number; unit: Food["servingUnit"] }[]; name: string }>({ open: false, items: [], name: "" });
  const [history, setHistory] = React.useState<{ open: boolean; foodId: ID | null; name: string }>({ open: false, foodId: null, name: "" });
  const [targetsOpen, setTargetsOpen] = React.useState(false);
  const [pickerOpen, setPickerOpen] = React.useState(false); // mobile search sheet

  const openFood = (food: Food) => { setPickerOpen(false); setLogTarget({ kind: "food", food }); setLogOpen(true); };
  const openMeal = (meal: SavedMeal) => { setPickerOpen(false); setMealLog({ open: true, meal }); };
  const openQuick = () => { setPickerOpen(false); setQuick({ open: true, entry: null }); };
  const openCreate = (name: string) => { setPickerOpen(false); setFoodForm({ open: true, name }); };

  const actions = {
    onEdit: (e: FoodEntry) => {
      if (e.foodId === null) setQuick({ open: true, entry: e });
      else { setLogTarget({ kind: "entry", entry: e }); setLogOpen(true); }
    },
    onLogAgain: (e: FoodEntry) => {
      const f = e.foodId ? foods?.get(e.foodId) : undefined;
      if (!f || f.deletedAt) { toast.error("That food was deleted", { body: "The entry stays, but it can't be logged again from the saved food." }); return; }
      openFood(f);
    },
    onHistory: (e: FoodEntry) => setHistory({ open: true, foodId: e.foodId, name: e.snapshot.name }),
    onSaveAsMeal: (entries: FoodEntry[], label: string | null) => {
      const items = entries.filter((e) => e.foodId && foods?.get(e.foodId) && !foods.get(e.foodId)!.deletedAt).map((e) => ({ foodId: e.foodId!, quantity: e.quantity, unit: e.unit }));
      if (items.length === 0) { toast.error("Nothing to save", { body: "Quick adds and deleted foods can't go into a saved meal." }); return; }
      setMealForm({ open: true, items, name: label ?? "" });
    },
  };

  const searchPanel = (autoFocus: boolean) => (
    <FoodSearch autoFocus={autoFocus} onPick={openFood} onPickMeal={openMeal} onQuickAdd={openQuick} onCreate={openCreate} className="h-full" />
  );

  return (
    <div>
      <FoodNav />
      <PageHeader
        title="Food"
        subtitle={date === today ? "Today's diary" : "Past days stay fully editable"}
        actions={<DateNav value={date} today={today} onChange={setDate} />}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] xl:items-start">
        <div className="min-w-0 space-y-5">
          {day.loading ? (
            <Skeleton className="h-44" />
          ) : (
            <NutritionSummary sum={day} entries={day.entries} targets={settings?.nutritionTargets} onSetTargets={() => setTargetsOpen(true)} />
          )}

          <Staples date={date} />

          {/* Mobile: logging entry points (desktop has the side panel) */}
          <div className="grid grid-cols-[1fr_auto] gap-2 xl:hidden">
            <Button size="lg" onClick={() => setPickerOpen(true)}><Search className="h-4 w-4" /> Log food</Button>
            <Button size="lg" variant="secondary" onClick={openQuick} aria-label="Quick add"><Zap className="h-4 w-4" /> Quick</Button>
          </div>

          <Card>
            <CardTitle
              action={labels.length > 0 && (
                <Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "time", label: "Time" }, { value: "label", label: "Labels" }]} />
              )}
            >
              Entries
            </CardTitle>
            {day.loading ? (
              <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            ) : day.entries.length === 0 ? (
              <EmptyState
                title={date === today ? "Nothing logged yet today" : "Nothing logged on this day"}
                body="Search your foods, use a saved meal, or quick add the numbers."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button className="xl:hidden" onClick={() => setPickerOpen(true)}><Plus className="h-4 w-4" /> Log food</Button>
                    <Button variant="secondary" onClick={openQuick}><Zap className="h-4 w-4" /> Quick add</Button>
                  </div>
                }
              />
            ) : (
              <EntryList entries={day.entries} tz={tz} grouped={grouped} actions={actions} />
            )}
          </Card>

          <WeekCard endKey={date} today={today} targets={settings?.nutritionTargets} onPickDay={setDate} />
        </div>

        <aside className="hidden xl:sticky xl:top-6 xl:block">
          <Card className="flex h-[calc(100dvh-6rem)] max-h-[44rem] flex-col">
            <CardTitle>Log food</CardTitle>
            {searchPanel(true)}
          </Card>
        </aside>
      </div>

      <Sheet open={pickerOpen} onOpenChange={setPickerOpen} title="Log food" description="Search, or tap a recent food or favourite.">
        <div className="h-[60dvh]">{searchPanel(true)}</div>
      </Sheet>

      <LogFoodSheet open={logOpen} onOpenChange={setLogOpen} target={logTarget} dateKey={date} />
      <QuickAddSheet open={quick.open} onOpenChange={(o) => setQuick((q) => ({ ...q, open: o }))} dateKey={date} entry={quick.entry} />
      <FoodFormSheet open={foodForm.open} onOpenChange={(o) => setFoodForm((f) => ({ ...f, open: o }))} initialName={foodForm.name} onSaved={(f) => setTimeout(() => openFood(f), 150)} />
      <LogMealSheet open={mealLog.open} onOpenChange={(o) => setMealLog((m) => ({ ...m, open: o }))} meal={mealLog.meal} dateKey={date} />
      <MealFormSheet open={mealForm.open} onOpenChange={(o) => setMealForm((m) => ({ ...m, open: o }))} initialItems={mealForm.items} initialName={mealForm.name} />
      <FoodHistorySheet open={history.open} onOpenChange={(o) => setHistory((h) => ({ ...h, open: o }))} foodId={history.foodId} name={history.name} tz={tz} onPickDay={(k) => { setHistory((h) => ({ ...h, open: false })); setDate(k); }} />
      <TargetsSheet open={targetsOpen} onOpenChange={setTargetsOpen} />
    </div>
  );
}
