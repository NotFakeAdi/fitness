"use client";
import * as React from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button, Collapse, Field, Input, Sheet, Switch, toast } from "@/components/ui";
import type { FoodUnit, ID, SavedMeal } from "@/lib/types";
import { servingText } from "@/lib/food/units";
import { nutrientsFor } from "@/lib/food/totals";
import { createMeal, updateMeal, validateMeal } from "@/lib/food/actions";
import { MacroGrid, MacroLine } from "./parts";
import { QuantityPicker } from "./quantity-picker";
import { FoodSearch, mealPreview } from "./food-search";
import { useFoodMap } from "./hooks";
import { useOpenReset } from "./log-food-sheet";

type Item = { foodId: ID; quantity: number | null; unit: FoodUnit };

/** Create or edit a saved food combination. */
export function MealFormSheet({ open, onOpenChange, meal, initialItems, initialName }: {
  open: boolean; onOpenChange: (v: boolean) => void; meal?: SavedMeal | null;
  initialItems?: { foodId: ID; quantity: number; unit: FoodUnit }[]; initialName?: string;
}) {
  const foods = useFoodMap();
  const [s, set] = useOpenReset(open, () => ({
    name: meal?.name ?? initialName ?? "",
    favorite: meal?.favorite ?? false,
    items: (meal?.items ?? initialItems ?? []).map((i) => ({ ...i })) as Item[],
    picking: !meal && !(initialItems?.length),
  }));
  const [touched, setTouched] = useOpenReset(open, () => false);
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false); // sync guard: a double tap must not create two

  const clean = { name: s.name, favorite: s.favorite, items: s.items.map((i) => ({ ...i, quantity: i.quantity ?? 0 })) };
  const error = foods ? validateMeal(clean, foods) : "Loading";
  const preview = foods ? mealPreview({ ...(meal ?? ({} as SavedMeal)), ...clean }, foods) : null;

  const save = async () => {
    setTouched(true);
    if (error || busy || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (meal) await updateMeal(meal.id, clean);
      else await createMeal(clean);
      toast.success(meal ? "Meal updated" : "Meal saved", meal ? { body: "Meals already logged keep their own entries." } : undefined);
      onOpenChange(false);
    } catch (e) {
      toast.error("Couldn't save", { body: String((e as Error)?.message ?? e) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={meal ? "Edit meal" : "New saved meal"}
      description="A combination of your foods with quantities, logged in one tap."
      footer={
        <>
          {touched && error && <span className="mr-auto self-center text-xs text-bad">{error}</span>}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{meal ? "Save changes" : "Save meal"}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-end gap-3">
          <Field label="Name" className="flex-1">
            <Input value={s.name} maxLength={80} placeholder="e.g. Usual breakfast" onChange={(e) => set((p) => ({ ...p, name: e.target.value }))} />
          </Field>
          <label className="flex h-11 items-center gap-2 text-sm text-muted">
            Favourite <Switch checked={s.favorite} onCheckedChange={(v) => set((p) => ({ ...p, favorite: v }))} label="Favourite" />
          </label>
        </div>

        <div className="space-y-2">
          {s.items.map((it, i) => {
            const f = foods?.get(it.foodId);
            return (
              <div key={`${it.foodId}-${i}`} className="rounded-xl border border-line/70 bg-bg/30 p-3">
                <div className="mb-2 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{f?.name ?? "Missing food"}{f?.deletedAt && <span className="ml-1 text-xs font-normal text-warn">(deleted)</span>}</div>
                    {f && <div className="text-xs text-muted">{servingText(f)}</div>}
                  </div>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${f?.name ?? "item"}`} className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10" onClick={() => set((p) => ({ ...p, items: p.items.filter((_, j) => j !== i) }))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {f && (
                  <>
                    <QuantityPicker compact food={f} quantity={it.quantity} unit={it.unit}
                      onChange={(q, u) => set((p) => ({ ...p, items: p.items.map((x, j) => (j === i ? { ...x, quantity: q, unit: u } : x)) }))} />
                    <MacroLine className="mt-2" n={it.quantity ? nutrientsFor(f, it.quantity, it.unit) : null} />
                  </>
                )}
              </div>
            );
          })}
        </div>

        {!s.picking ? (
          <Button variant="outline" className="w-full" onClick={() => set((p) => ({ ...p, picking: true }))}><Plus className="h-4 w-4" /> Add food</Button>
        ) : null}
        <Collapse open={s.picking}>
          <div className="rounded-xl border border-line/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Add a food</span>
              {s.items.length > 0 && <Button size="sm" variant="ghost" onClick={() => set((p) => ({ ...p, picking: false }))}><X className="h-4 w-4" /> Done</Button>}
            </div>
            <FoodSearch
              listClassName="max-h-64"
              onPick={(f) => set((p) => ({ ...p, picking: false, items: [...p.items, { foodId: f.id, quantity: f.servingQty, unit: f.servingUnit }] }))}
            />
          </div>
        </Collapse>

        {s.items.length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Meal total</div>
            <MacroGrid n={preview?.totals ?? null} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
