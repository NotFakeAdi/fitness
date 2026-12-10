"use client";
import * as React from "react";
import { Layers, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, EmptyState, Menu, PageHeader, Skeleton, toast } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, todayKey } from "@/lib/time";
import type { SavedMeal } from "@/lib/types";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { createMeal, deleteMeal, restoreMeal, updateMeal } from "@/lib/food/actions";
import { FavButton, MacroLine, UnknownNote } from "./parts";
import { MealFormSheet } from "./meal-form-sheet";
import { LogMealSheet } from "./log-meal-sheet";
import { mealPreview } from "./food-search";
import { FoodNav } from "./food-nav";
import { useFoodMap, useMeals } from "./hooks";

/** Saved food combinations. Logging one creates an entry per item, each with its own snapshot. */
export function MealsView() {
  const settings = useSettings();
  const today = todayKey(settings?.timezone ?? DEFAULT_TZ);
  const meals = useMeals();
  const foods = useFoodMap();
  const [form, setForm] = React.useState<{ open: boolean; meal: SavedMeal | null }>({ open: false, meal: null });
  const [log, setLog] = React.useState<{ open: boolean; meal: SavedMeal | null }>({ open: false, meal: null });

  const remove = async (m: SavedMeal) => {
    await deleteMeal(m.id);
    toast.info(`Deleted ${m.name}`, { body: "Entries already logged stay.", action: { label: "Undo", onClick: () => void restoreMeal(m.id) } });
  };
  const duplicate = async (m: SavedMeal) => {
    await createMeal({ name: `${m.name} (copy)`, items: m.items, favorite: false });
    toast.success(`Duplicated ${m.name}`);
  };
  const sorted = React.useMemo(() => [...(meals ?? [])].sort((a, b) => Number(b.favorite) - Number(a.favorite)), [meals]);

  return (
    <div>
      <FoodNav />
      <PageHeader
        title="Saved meals"
        subtitle="Food combinations you eat often, logged in one action."
        actions={<Button onClick={() => setForm({ open: true, meal: null })}><Plus className="h-4 w-4" /> New meal</Button>}
      />

      {meals === undefined ? (
        <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : meals.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-8 w-8" />}
          title="No saved meals yet"
          body="Combine foods from My foods with their usual quantities. You can also save a labelled group from the diary."
          action={<Button onClick={() => setForm({ open: true, meal: null })}><Plus className="h-4 w-4" /> Create a meal</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {sorted.map((m) => {
            const p = mealPreview(m, foods);
            const missing = m.items.some((it) => !foods?.get(it.foodId) || foods.get(it.foodId)!.deletedAt);
            return (
              <Card key={m.id} className="flex flex-col">
                <div className="mb-2 flex items-start gap-1">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold">{m.name}</h3>
                    <p className="text-xs text-muted">{m.items.length} item{m.items.length === 1 ? "" : "s"}</p>
                  </div>
                  <FavButton on={m.favorite} onToggle={() => void updateMeal(m.id, { favorite: !m.favorite })} />
                  <Menu
                    trigger={<Button size="icon" variant="ghost" aria-label={`Actions for ${m.name}`} className="h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10"><MoreHorizontal className="h-4 w-4" /></Button>}
                    items={[
                      { label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: () => setForm({ open: true, meal: m }) },
                      { label: "Duplicate", icon: <Layers className="h-4 w-4" />, onSelect: () => void duplicate(m) },
                      "separator",
                      { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void remove(m) },
                    ]}
                  />
                </div>
                <ul className="mb-3 space-y-0.5 text-sm">
                  {m.items.map((it, i) => {
                    const f = foods?.get(it.foodId);
                    return (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="truncate text-ink/90">{f?.name ?? "Missing food"}{f?.deletedAt && <span className="ml-1 text-xs text-warn">(deleted)</span>}</span>
                        <span className="tnum shrink-0 text-muted">{fmtQty(it.quantity)} {unitLabel(it.unit, it.quantity)}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-auto flex items-end justify-between gap-3 border-t border-line/60 pt-3">
                  <div className="min-w-0">
                    <MacroLine n={p?.totals ?? null} />
                    {p && <UnknownNote n={p.unknown.calories} />}
                  </div>
                  <Button size="sm" onClick={() => setLog({ open: true, meal: m })} disabled={!foods || m.items.length === 0}>Log</Button>
                </div>
                {missing && <p className="mt-2 text-xs text-warn">A food in this meal was deleted. It still logs with its last saved values; edit the meal to replace it.</p>}
              </Card>
            );
          })}
        </div>
      )}

      <MealFormSheet open={form.open} onOpenChange={(o) => setForm((s) => ({ ...s, open: o }))} meal={form.meal} />
      <LogMealSheet open={log.open} onOpenChange={(o) => setLog((s) => ({ ...s, open: o }))} meal={log.meal} dateKey={today} />
    </div>
  );
}
