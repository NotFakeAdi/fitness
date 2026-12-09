"use client";
import * as React from "react";
import { ChevronRight, Layers, Plus, Search, Zap } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button, EmptyState, Segmented, Skeleton } from "@/components/ui";
import type { Food, ID, Nutrients, SavedMeal } from "@/lib/types";
import { recentFoods, searchFoods } from "@/lib/food/foods";
import { fmtNum } from "@/lib/units";
import { servingText } from "@/lib/food/units";
import { nutrientsFor, sumNutrientList } from "@/lib/food/totals";
import { setFavorite } from "@/lib/food/actions";
import { FavButton } from "./parts";
import { useFoodMap, useFoods, useMeals } from "./hooks";

type Tab = "recent" | "favorites" | "all" | "meals";

/** Saved-meal totals from the current saved foods (preview only; logging snapshots each item). */
export function mealPreview(meal: SavedMeal, foods: Map<ID, Food> | undefined) {
  if (!foods) return null;
  const parts = meal.items.map((it) => {
    const f = foods.get(it.foodId);
    return f ? nutrientsFor(f, it.quantity, it.unit) : null;
  });
  if (parts.some((p) => p === null)) return null;
  return sumNutrientList(parts as Nutrients[]);
}

export function FoodRow({ food, onPick, right }: { food: Food; onPick: (f: Food) => void; right?: React.ReactNode }) {
  return (
    <li className="group flex items-center gap-1 rounded-xl transition-colors hover:bg-white/[0.04]">
      <button type="button" onClick={() => onPick(food)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2.5 text-left">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">{food.name}</div>
          <div className="truncate text-xs text-muted">
            {food.brand && <>{food.brand} · </>}{servingText(food)}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="tnum text-sm font-semibold text-ink">{fmtNum(food.nutrients.calories, 0)}</div>
          <div className="text-[10px] uppercase tracking-wide text-muted">kcal</div>
        </div>
      </button>
      {right ?? <FavButton on={food.favorite} onToggle={() => void setFavorite(food.id, !food.favorite)} />}
    </li>
  );
}

/**
 * Fast food finder: search (name + brand), recent, favourites, all, saved meals.
 * Enter picks the first result.
 */
export function FoodSearch({
  onPick, onPickMeal, onQuickAdd, onCreate, autoFocus, className, listClassName,
}: {
  onPick: (f: Food) => void;
  onPickMeal?: (m: SavedMeal) => void;
  onQuickAdd?: () => void;
  onCreate?: (name: string) => void;
  autoFocus?: boolean;
  className?: string;
  listClassName?: string;
}) {
  const foods = useFoods();
  const meals = useMeals();
  const foodMap = useFoodMap();
  const [q, setQ] = React.useState("");
  const live = React.useMemo(() => (foods ?? []).filter((f) => !f.archived), [foods]);
  const recent = React.useMemo(() => recentFoods(live, 15), [live]);
  const [tabState, setTab] = React.useState<Tab | null>(null);
  const tab: Tab = tabState ?? (recent.length ? "recent" : "all");

  const results = React.useMemo(() => {
    if (q.trim()) return searchFoods(live, q);
    if (tab === "recent") return recent;
    if (tab === "favorites") return live.filter((f) => f.favorite).sort((a, b) => a.name.localeCompare(b.name));
    if (tab === "all") return [...live].sort((a, b) => a.name.localeCompare(b.name));
    return [];
  }, [q, tab, live, recent]);

  const mealResults = React.useMemo(() => {
    const list = meals ?? [];
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      return onPickMeal ? list.filter((m) => m.name.toLowerCase().includes(needle)) : [];
    }
    return tab === "meals" ? list : [];
  }, [meals, q, tab, onPickMeal]);

  const tabs: { value: Tab; label: string }[] = [
    { value: "recent", label: "Recent" },
    { value: "favorites", label: "Favourites" },
    { value: "all", label: "All" },
    ...(onPickMeal ? [{ value: "meals" as Tab, label: "Meals" }] : []),
  ];

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          aria-label="Search foods"
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (results[0]) onPick(results[0]);
              else if (mealResults[0] && onPickMeal) onPickMeal(mealResults[0]);
            }
            if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); }
          }}
          placeholder="Search your foods"
          className="h-12 w-full rounded-xl border border-line bg-bg/60 pl-10 pr-3 text-ink outline-none transition-colors placeholder:text-muted/60 focus:border-peach/70 focus:bg-bg"
        />
      </div>

      {(onQuickAdd || onCreate) && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {onQuickAdd && <Button variant="secondary" size="sm" onClick={onQuickAdd}><Zap className="h-4 w-4" /> Quick add</Button>}
          {onCreate && <Button variant="secondary" size="sm" onClick={() => onCreate(q.trim())}><Plus className="h-4 w-4" /> New food</Button>}
        </div>
      )}

      {!q.trim() && (
        <Segmented<Tab> size="sm" className="mt-3 w-full" value={tab} onChange={setTab} options={tabs} />
      )}

      <div className={cn("mt-2 min-h-0 flex-1 overflow-y-auto", listClassName)}>
        {foods === undefined ? (
          <div className="space-y-2 pt-1">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : live.length === 0 && (meals ?? []).length === 0 ? (
          <EmptyState
            className="mt-2 py-8"
            title="No foods yet"
            body="Add the foods you actually eat, with values from the label. Nothing is pre-filled."
            action={onCreate && <Button size="sm" onClick={() => onCreate(q.trim())}><Plus className="h-4 w-4" /> Create a food</Button>}
          />
        ) : (
          <>
            {mealResults.length > 0 && onPickMeal && (
              <ul className="mb-1">
                {mealResults.map((m) => {
                  const p = mealPreview(m, foodMap);
                  return (
                    <li key={m.id}>
                      <button type="button" onClick={() => onPickMeal(m)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.04]">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose/25 text-peach"><Layers className="h-4 w-4" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{m.name}</div>
                          <div className="text-xs text-muted">{m.items.length} item{m.items.length === 1 ? "" : "s"}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="tnum text-sm font-semibold">{fmtNum(p?.totals.calories, 0)}</div>
                          <div className="text-[10px] uppercase tracking-wide text-muted">kcal</div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {results.length > 0 && (
              <ul>{results.map((f) => <FoodRow key={f.id} food={f} onPick={onPick} />)}</ul>
            )}
            {results.length === 0 && mealResults.length === 0 && (
              <div className="px-2 py-8 text-center text-sm text-muted">
                {q.trim() ? (
                  <>
                    No match for “{q.trim()}”.
                    {onCreate && <div className="mt-3"><Button size="sm" variant="outline" onClick={() => onCreate(q.trim())}><Plus className="h-4 w-4" /> Create “{q.trim()}”</Button></div>}
                  </>
                ) : tab === "recent" ? "Foods you log will appear here."
                  : tab === "favorites" ? "Tap the star on a food to keep it one tap away."
                  : tab === "meals" ? "No saved meals yet. Build one from Saved meals."
                  : "No foods yet."}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
