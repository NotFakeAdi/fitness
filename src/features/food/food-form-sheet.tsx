"use client";
import * as React from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { Button, Field, Input, NativeSelect, NumberInput, Segmented, Sheet, Switch, toast } from "@/components/ui";
import type { Food, FoodUnit, NutrientSource } from "@/lib/types";
import { draftFromFood, emptyDraft, foodFieldsFromDraft, MACRO_LABEL, MACRO_UNIT, MICRO_UNITS, validateDraft, type FoodDraft, type MicroUnit } from "@/lib/food/foods";
import { FOOD_UNITS, isMassUnit, unitLabel } from "@/lib/food/units";
import { MACRO_KEYS } from "@/lib/food/totals";
import { createFood, updateFood } from "@/lib/food/actions";
import { useOpenReset } from "./log-food-sheet";
import { useCommonFoods } from "./use-common-foods";

const MICRO_UNIT_LABEL: Record<MicroUnit, string> = { mg: "mg", g: "g", mcg: "µg", iu: "IU", pct: "% DV" };

/**
 * Create or edit a saved food. Editing never touches entries already logged
 * (each entry keeps its own snapshot).
 */
export function FoodFormSheet({ open, onOpenChange, food, initialName, initialDraft, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; food?: Food | null; initialName?: string;
  /** Prefill a new food (e.g. an Open Food Facts product to review before saving). */
  initialDraft?: FoodDraft | null;
  onSaved?: (f: Food) => void;
}) {
  const [d, setD] = useOpenReset<FoodDraft>(open, () => (food ? draftFromFood(food) : initialDraft ? { ...initialDraft, micros: initialDraft.micros.map((m) => ({ ...m })) } : { ...emptyDraft(), name: initialName ?? "" }));
  const [touched, setTouched] = useOpenReset(open, () => false);
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false); // sync guard: a double tap must not create two
  const errors = validateDraft(d);
  const ok = Object.keys(errors).length === 0;
  const set = (p: Partial<FoodDraft>) => setD((x) => ({ ...x, ...p }));
  // New foods: suggest common foods by name and fill every field from one (all still editable).
  const creating = !food && !initialDraft;
  const [filled, setFilled] = useOpenReset<string | null>(open, () => null);
  const common = useCommonFoods(creating && open);
  const suggestions = creating && common && d.name.trim().length >= 2 && d.name !== filled ? common.searchCommonFoods(d.name, 3) : [];
  const fillFrom = (r: NonNullable<typeof common>["COMMON_FOODS"][number]) => {
    if (!common) return;
    const next = draftFromFood(common.refToFoodFields(r));
    setD((x) => ({ ...next, favorite: x.favorite }));
    setFilled(next.name);
  };
  const macroKcal = d.protein !== null && d.carbs !== null && d.fat !== null ? d.protein * 4 + d.carbs * 4 + d.fat * 9 : null;

  const save = async () => {
    setTouched(true);
    if (!ok || busy || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const fields = foodFieldsFromDraft(d);
      const saved = food ? await updateFood(food.id, fields) : await createFood(fields);
      if (saved) {
        toast.success(food ? "Food updated" : "Food saved");
        onSaved?.(saved);
      }
      onOpenChange(false);
    } catch (e) {
      toast.error("Couldn't save", { body: String((e as Error)?.message ?? e) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const err = (k: keyof typeof errors) => touched && errors[k] ? <p className="mt-1 text-xs text-bad">{errors[k]}</p> : null;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={food ? "Edit food" : initialDraft ? "Review food" : "New food"}
      description="Blank = unknown, not zero"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy || (touched && !ok)}>{food ? "Save changes" : "Save food"}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <Input autoFocus value={d.name} maxLength={100} placeholder="e.g. Egg" onChange={(e) => set({ name: e.target.value })} />
            {err("name")}
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Fill from a common food">
                {suggestions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => fillFrom(r)}
                    className="flex min-h-10 max-w-full items-center gap-1.5 rounded-lg border border-line px-2.5 text-left text-xs transition-colors hover:border-muted hover:bg-white/5"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-peach" />
                    <span className="truncate"><span className="text-muted">Fill from </span><span className="font-semibold text-ink">{r.name}</span></span>
                    <span className="tnum shrink-0 text-muted">· {Math.round(r.kcal)} kcal/100 {r.base}</span>
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label="Brand">
            <Input value={d.brand} maxLength={80} onChange={(e) => set({ brand: e.target.value })} />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted">Serving size</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <NumberInput aria-label="Serving quantity" value={d.servingQty} onValue={(v) => set({ servingQty: v })} />
            <NativeSelect aria-label="Serving unit" value={d.servingUnit} onChange={(e) => set({ servingUnit: e.target.value as FoodUnit })}>
              {FOOD_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u, d.servingQty ?? 2)}</option>)}
            </NativeSelect>
            {!isMassUnit(d.servingUnit) && (
              <label className="col-span-2 block sm:col-span-1">
                <span className="sr-only">Grams per serving</span>
                <div className="relative">
                  <NumberInput aria-label="Grams per serving" placeholder="weight (optional)" value={d.servingGrams} onValue={(v) => set({ servingGrams: v })} className="pr-10" />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">g</span>
                </div>
              </label>
            )}
          </div>
          {err("servingQty")}{err("servingGrams")}
          {!isMassUnit(d.servingUnit) && !d.servingGrams && <p className="mt-1.5 text-xs text-muted">Add weight to log in grams</p>}
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted">Nutrition per serving</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {MACRO_KEYS.map((k) => (
              <Field key={k} label={MACRO_LABEL[k]} hint={MACRO_UNIT[k]} className={k === "calories" ? "col-span-2 sm:col-span-1" : undefined}>
                <NumberInput value={d[k]} placeholder="unknown" onValue={(v) => set({ [k]: v } as Partial<FoodDraft>)} />
              </Field>
            ))}
          </div>
          {err("nutrients")}
          {macroKcal !== null && d.calories !== null && Math.abs(macroKcal - d.calories) > Math.max(30, d.calories * 0.25) && (
            <p className="mt-1.5 text-xs text-warn">Macros add up to ≈{Math.round(macroKcal)} kcal</p>
          )}
        </fieldset>

        <fieldset>
          <div className="mb-1.5 flex items-center justify-between">
            <legend className="text-xs font-medium text-muted">Micronutrients</legend>
            <Button size="sm" variant="ghost" onClick={() => set({ micros: [...d.micros, { name: "", unit: "mg", value: null }] })}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
          <div className="space-y-2">
            {d.micros.map((m, i) => (
              <div key={i} className="grid grid-cols-[1fr_5.5rem_6.5rem_auto] gap-2 max-[420px]:grid-cols-[1fr_5rem_auto] ">
                <Input aria-label="Micronutrient name" placeholder="e.g. sodium" value={m.name} maxLength={40} className="max-[420px]:col-span-3"
                  onChange={(e) => set({ micros: d.micros.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                <NumberInput aria-label="Amount" value={m.value} onValue={(v) => set({ micros: d.micros.map((x, j) => (j === i ? { ...x, value: v } : x)) })} />
                <NativeSelect aria-label="Unit" value={m.unit} onChange={(e) => set({ micros: d.micros.map((x, j) => (j === i ? { ...x, unit: e.target.value as MicroUnit } : x)) })}>
                  {MICRO_UNITS.map((u) => <option key={u} value={u}>{MICRO_UNIT_LABEL[u]}</option>)}
                </NativeSelect>
                <Button size="icon" variant="ghost" aria-label="Remove micronutrient" onClick={() => set({ micros: d.micros.filter((_, j) => j !== i) })}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          {err("micros")}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1.5 text-xs font-medium text-muted">Where the numbers came from</legend>
          <Segmented<NutrientSource>
            value={d.source}
            onChange={(v) => set({ source: v })}
            options={[{ value: "manual", label: "Manual" }, { value: "label", label: "Label" }, { value: "imported", label: "Imported" }]}
          />
          <Input value={d.sourceNote} maxLength={200} placeholder="Source note (optional), e.g. pack photo 2026, brand website" onChange={(e) => set({ sourceNote: e.target.value })} />
        </fieldset>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
          <span className="text-sm">Favourite</span>
          <Switch checked={d.favorite} onCheckedChange={(v) => set({ favorite: v })} label="Favourite" />
        </label>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
