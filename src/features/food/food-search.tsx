"use client";
import * as React from "react";
import { ChevronRight, Globe, Layers, Loader2, Plus, ScanBarcode, Search, WifiOff, Zap } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button, EmptyState, Segmented, Skeleton, toast } from "@/components/ui";
import type { Food, ID, Nutrients, SavedMeal } from "@/lib/types";
import { draftFromFood, recentFoods, searchFoods, type FoodDraft } from "@/lib/food/foods";
import { fmtNum } from "@/lib/units";
import { servingText } from "@/lib/food/units";
import { nutrientsFor, sumNutrientList } from "@/lib/food/totals";
import { setFavorite } from "@/lib/food/actions";
import {
  barcodeKey, findFoodByBarcode, importOffProduct, localFoodForBarcode, offCodeOf, offToFoodFields,
  type OffBasis, type OffProduct,
} from "@/lib/food/open-food-facts";
import { FavButton } from "./parts";
import { useFoodMap, useFoods, useMeals } from "./hooks";
import { OFF_MIN_CHARS, OffRow, useOffSearch } from "./off-search";
import { BarcodeSheet } from "./barcode-sheet";
import { FoodFormSheet } from "./food-form-sheet";

type Tab = "recent" | "favorites" | "all" | "meals";

/** Fewer local matches than this and Open Food Facts is searched too. */
const LOCAL_ENOUGH = 5;
const BARCODE_RE = /^\d{8,14}$/;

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
 * Enter picks the first result. With few local matches it also searches Open Food Facts
 * (online only); a barcode can be scanned or typed. Picked products become normal saved foods.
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
  const qt = q.trim();
  const live = React.useMemo(() => (foods ?? []).filter((f) => !f.archived), [foods]);
  const recent = React.useMemo(() => recentFoods(live, 15), [live]);
  const [tabState, setTab] = React.useState<Tab | null>(null);
  const tab: Tab = tabState ?? (recent.length ? "recent" : "all");
  const barcodeQuery = BARCODE_RE.test(qt);

  const results = React.useMemo(() => {
    if (qt) {
      const found = searchFoods(live, qt);
      // A typed barcode finds the food saved from it.
      const byCode = BARCODE_RE.test(qt) ? findFoodByBarcode(live, qt) : null;
      return byCode && !found.includes(byCode) ? [byCode, ...found] : found;
    }
    if (tab === "recent") return recent;
    if (tab === "favorites") return live.filter((f) => f.favorite).sort((a, b) => a.name.localeCompare(b.name));
    if (tab === "all") return [...live].sort((a, b) => a.name.localeCompare(b.name));
    return [];
  }, [qt, tab, live, recent]);

  const mealResults = React.useMemo(() => {
    const list = meals ?? [];
    if (qt) {
      const needle = qt.toLowerCase();
      return onPickMeal ? list.filter((m) => m.name.toLowerCase().includes(needle)) : [];
    }
    return tab === "meals" ? list : [];
  }, [meals, qt, tab, onPickMeal]);

  // ---- Open Food Facts
  const remoteWanted = foods !== undefined && !barcodeQuery && qt.length >= OFF_MIN_CHARS && results.length < LOCAL_ENOUGH;
  const remote = useOffSearch(qt, remoteWanted);
  const remoteList = React.useMemo(() => {
    if (remote.status !== "ok") return [];
    const mine = new Set((foods ?? []).filter((f) => !f.deletedAt).map(offCodeOf).filter((c): c is string => !!c).map(barcodeKey));
    return remote.products.filter((p) => !mine.has(barcodeKey(p.code)));
  }, [remote, foods]);

  const [scan, setScan] = React.useState<{ open: boolean; code: string | null }>({ open: false, code: null });
  const [review, setReview] = React.useState<{ open: boolean; draft: FoodDraft | null }>({ open: false, draft: null });
  const [importing, setImporting] = React.useState<string | null>(null);

  const pickRemote = async (p: OffProduct, basis?: OffBasis) => {
    if (importing) return;
    setImporting(p.code);
    try {
      const { food, created } = await importOffProduct(p, basis);
      if (created) toast.success("Saved to your foods", { body: "From Open Food Facts. Logging it again works offline." });
      setScan({ open: false, code: null });
      onPick(food);
    } catch (e) {
      toast.error("Couldn't save", { body: String((e as Error)?.message ?? e) });
    } finally {
      setImporting(null);
    }
  };

  const reviewRemote = async (p: OffProduct, basis?: OffBasis) => {
    const existing = await localFoodForBarcode(p.code);
    setScan({ open: false, code: null });
    if (existing) {
      toast.info("Already in your foods", { body: "Using the one you saved before." });
      onPick(existing);
      return;
    }
    setReview({ open: true, draft: draftFromFood(offToFoodFields(p, basis)) });
  };

  const tabs: { value: Tab; label: string }[] = [
    { value: "recent", label: "Recent" },
    { value: "favorites", label: "Favourites" },
    { value: "all", label: "All" },
    ...(onPickMeal ? [{ value: "meals" as Tab, label: "Meals" }] : []),
  ];

  const noLocal = results.length === 0 && mealResults.length === 0;
  const remoteBusy = remoteWanted && remote.status === "loading";

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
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
                else if (barcodeQuery) setScan({ open: true, code: qt });
                else if (remoteList[0]) void pickRemote(remoteList[0]);
              }
              if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); }
            }}
            placeholder="Search foods or type a barcode"
            className="h-12 w-full rounded-xl border border-line bg-bg/60 pl-10 pr-3 text-ink outline-none transition-colors placeholder:text-muted/60 focus:border-peach/70 focus:bg-bg"
          />
        </div>
        <Button variant="secondary" className="h-12 w-12 shrink-0 px-0" aria-label="Scan a barcode" title="Scan a barcode" onClick={() => setScan({ open: true, code: null })}>
          <ScanBarcode className="h-5 w-5" />
        </Button>
      </div>

      {(onQuickAdd || onCreate) && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {onQuickAdd && <Button variant="secondary" size="sm" onClick={onQuickAdd}><Zap className="h-4 w-4" /> Quick add</Button>}
          {onCreate && <Button variant="secondary" size="sm" onClick={() => onCreate(qt)}><Plus className="h-4 w-4" /> New food</Button>}
        </div>
      )}

      {!qt && (
        <Segmented<Tab> size="sm" className="mt-3 w-full" value={tab} onChange={setTab} options={tabs} />
      )}

      <div className={cn("mt-2 min-h-0 flex-1 overflow-y-auto", listClassName)}>
        {foods === undefined ? (
          <div className="space-y-2 pt-1">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : !qt && live.length === 0 && (meals ?? []).length === 0 ? (
          <EmptyState
            className="mt-2 py-8"
            title="No foods yet"
            body="Search Open Food Facts, scan a barcode, or add the foods you eat with values from the label."
            action={onCreate && <Button size="sm" onClick={() => onCreate(qt)}><Plus className="h-4 w-4" /> Create a food</Button>}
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

            {barcodeQuery && results.length === 0 && (
              <button
                type="button"
                onClick={() => setScan({ open: true, code: qt })}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-info/15 text-info"><ScanBarcode className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">Look up barcode <span className="tnum">{qt}</span></div>
                  <div className="text-xs text-muted">On Open Food Facts</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
              </button>
            )}

            {qt && noLocal && !barcodeQuery && remoteList.length === 0 && !remoteBusy && (
              <div className="px-2 py-6 text-center text-sm text-muted">
                No match for “{qt}”{remoteWanted && remote.status === "ok" ? " here or on Open Food Facts" : ""}.
                {onCreate && <div className="mt-3"><Button size="sm" variant="outline" onClick={() => onCreate(qt)}><Plus className="h-4 w-4" /> Create “{qt}”</Button></div>}
              </div>
            )}

            {remoteWanted && (remote.status === "offline" || remote.status === "error") && (
              <p className="flex items-center justify-center gap-1.5 px-2 py-2 text-xs text-muted/80" role="status">
                <WifiOff className="h-3.5 w-3.5" />
                {remote.status === "offline" ? "Offline — showing your foods only" : "Online search unavailable — showing your foods only"}
              </p>
            )}

            {remoteWanted && (remote.status === "loading" || remoteList.length > 0) && (
              <section className="mt-2 border-t border-line/60 pt-2" aria-label="Open Food Facts results">
                <div className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-info">
                  <Globe className="h-3.5 w-3.5" /> Open Food Facts
                  {remoteBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" aria-label="Searching" />}
                  <span className="ml-auto font-normal normal-case tracking-normal text-muted/70">Check against the pack</span>
                </div>
                {remoteBusy ? (
                  <div className="space-y-2 pt-1">{[0, 1].map((i) => <Skeleton key={i} className="h-12" />)}</div>
                ) : (
                  <ul>
                    {remoteList.map((p) => (
                      <OffRow key={p.code} product={p} busy={importing === p.code} onPick={(x) => void pickRemote(x)} onReview={(x) => void reviewRemote(x)} />
                    ))}
                  </ul>
                )}
              </section>
            )}

            {!qt && results.length === 0 && mealResults.length === 0 && (
              <div className="px-2 py-8 text-center text-sm text-muted">
                {tab === "recent" ? "Foods you log will appear here."
                  : tab === "favorites" ? "Tap the star on a food to keep it one tap away."
                  : tab === "meals" ? "No saved meals yet. Build one from Saved meals."
                  : "No foods yet."}
              </div>
            )}
          </>
        )}
      </div>

      <BarcodeSheet
        open={scan.open}
        onOpenChange={(v) => setScan((s) => ({ open: v, code: v ? s.code : null }))}
        initialCode={scan.code}
        onFood={(f) => { setScan({ open: false, code: null }); onPick(f); }}
        onImport={(p, basis) => pickRemote(p, basis)}
        onReview={(p, basis) => void reviewRemote(p, basis)}
        onCreate={onCreate ? () => { setScan({ open: false, code: null }); onCreate(""); } : undefined}
      />
      <FoodFormSheet
        open={review.open}
        onOpenChange={(v) => setReview((r) => ({ ...r, open: v }))}
        initialDraft={review.draft}
        onSaved={(f) => onPick(f)}
      />
    </div>
  );
}
