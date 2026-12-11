"use client";
import * as React from "react";
import { AlertTriangle, Minus, Pencil, Plus } from "lucide-react";
import { Button, Field, Input, Sheet, toast } from "@/components/ui";
import type { DateKey, SavedMeal } from "@/lib/types";
import { agoText, findRecentSame } from "@/lib/food/foods";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { nutrientsFor } from "@/lib/food/totals";
import { logMeal, scaleMealItems } from "@/lib/food/actions";
import { fmtNum } from "@/lib/units";
import { GroupInput } from "./group-input";
import { useFoodMap, useOpId, useRecentEntries } from "./hooks";
import { loggedToast, useOpenReset } from "./log-food-sheet";
import { mealPreview } from "./food-search";

const PORTIONS = ["0.5", "1", "1.5", "2"] as const;
type Portion = (typeof PORTIONS)[number];

/** Log a whole preset in one action, optionally scaled; every item becomes its own entry. */
export function LogMealSheet({ open, onOpenChange, meal, dateKey, onEdit }: {
  open: boolean; onOpenChange: (v: boolean) => void; meal: SavedMeal | null; dateKey: DateKey; onEdit: (meal: SavedMeal) => void;
}) {
  const foods = useFoodMap();
  const [s, set] = useOpenReset(open, () => ({ group: meal?.name ?? "", day: dateKey, portion: "1" as Portion }));
  const op = useOpId(open);
  const [busy, setBusy] = React.useState(false);
  const recent = useRecentEntries();
  if (!meal) return null;
  const scale = Number(s.portion);
  const items = scaleMealItems(meal.items, scale);
  const preview = mealPreview({ ...meal, items }, foods);
  const missing = meal.items.some((it) => !foods?.get(it.foodId));
  const again = findRecentSame(recent, { mealId: meal.id });

  const submit = async () => {
    if (!foods || busy || missing) return;
    setBusy(true);
    try {
      const r = await logMeal({ meal, foods, dateKey: s.day, group: s.group, clientOpId: op.id, scale });
      if (r.status === "ok") { loggedToast(`Logged ${meal.name}${scale === 1 ? "" : ` ×${s.portion}`}`, r.entries.map((e) => e.id)); onOpenChange(false); }
      else if (r.status === "duplicate") { toast.info("Already logged"); onOpenChange(false); }
      else toast.error(r.reason);
    } catch (e) {
      toast.error("Couldn't log", { body: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const portionIndex = PORTIONS.indexOf(s.portion);
  const setPortion = (offset: number) => {
    const portion = PORTIONS[portionIndex + offset];
    if (portion) set((current) => ({ ...current, portion }));
  };
  const totals = preview?.totals;
  const macros = [
    ["protein", totals?.protein],
    ["carbs", totals?.carbs],
    ["fat", totals?.fat],
  ] as const;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={meal.name}
      description="Saved preset"
      titleAction={<Button type="button" variant="ghost" size="sm" className="text-lavender" disabled={busy} onClick={() => onEdit(meal)}><Pencil className="size-3.5" /> Edit preset</Button>}
      footerClassName="block bg-surface"
      footer={
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Portion</span>
            <div role="group" aria-label="Adjust portion" className="flex items-center rounded-xl bg-elevated">
              <Button type="button" size="icon" variant="ghost" className="text-lavender" aria-label="Decrease portion" disabled={portionIndex === 0 || busy} onClick={() => setPortion(-1)}><Minus className="size-4" /></Button>
              <output aria-live="polite" className="tnum min-w-14 text-center text-sm font-bold">{s.portion}×</output>
              <Button type="button" size="icon" variant="ghost" className="text-lavender" aria-label="Increase portion" disabled={portionIndex === PORTIONS.length - 1 || busy} onClick={() => setPortion(1)}><Plus className="size-4" /></Button>
            </div>
          </div>
          <div className="space-y-1 border-t border-line pt-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <div className="flex items-baseline gap-1.5">
                <span className="tnum text-3xl font-bold tracking-tight" data-testid="preset-calories">{fmtNum(totals?.calories ?? null, 0)}</span>
                <span className="text-xs text-muted">kcal</span>
              </div>
              <span className="text-xs text-muted">For this portion</span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {macros.map(([label, value]) => <span key={label} className="tnum">{fmtNum(value ?? null)}{value != null && " g"} {label}</span>)}
            </div>
            {totals?.fiber != null && <p className="tnum text-xs text-muted">{fmtNum(totals.fiber)} g fibre</p>}
          </div>
          <Button className="w-full" size="lg" onClick={submit} disabled={busy || missing || !foods}>{again ? "Log again" : "Log meal"}</Button>
        </div>
      }
    >
      <div className="space-y-4 border-t border-line pt-4">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold">Ingredients</h3>
            <span className="text-xs text-muted">kcal</span>
          </div>
          <ul className="mt-1 divide-y divide-line">
            {items.map((it, i) => {
              const food = foods?.get(it.foodId);
              const kcal = food ? nutrientsFor(food, it.quantity, it.unit)?.calories : null;
              return (
                <li key={i} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold">{food?.name ?? "Missing food"}{food?.deletedAt && <span className="ml-1 text-xs font-normal text-warn">(deleted)</span>}</div>
                    <div className="tnum text-xs text-muted">{fmtQty(it.quantity)} {unitLabel(it.unit, it.quantity)}</div>
                  </div>
                  <span className="tnum shrink-0 text-sm">{fmtNum(kcal, 0)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        {again && (
          <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn" role="status">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Already logged {agoText(again.createdAt)}
          </div>
        )}
        <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <Field label="Day">
            <Input type="date" value={s.day} onChange={(e) => e.target.value && set((p) => ({ ...p, day: e.target.value }))} className="h-10 text-sm" />
          </Field>
          <Field label="Label">
            <GroupInput value={s.group} onChange={(g) => set((p) => ({ ...p, group: g }))} />
          </Field>
        </div>
      </div>
    </Sheet>
  );
}
