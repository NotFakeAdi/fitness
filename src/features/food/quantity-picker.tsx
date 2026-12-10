"use client";
import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { NativeSelect, NumberInput } from "@/components/ui";
import type { Food, FoodUnit } from "@/lib/types";
import { allowedUnits, cleanQty, convertQuantity, fmtQty, gramsPerServing, oneServingIn, quantityFactor, stepFor, unitLabel } from "@/lib/food/units";

type ServingInfo = Pick<Food, "servingQty" | "servingUnit" | "servingGrams">;

const MULTIPLIERS = [0.5, 1, 2, 3];

/** Label for a unit option, e.g. "serving (= 100 g)". */
export function unitOptionLabel(food: ServingInfo, u: FoodUnit) {
  if (u === "serving" && food.servingUnit !== "serving") return `servings (1 = ${fmtQty(food.servingQty)} ${unitLabel(food.servingUnit, food.servingQty)})`;
  return unitLabel(u, 2);
}

/**
 * Quantity entry: +/- stepper, decimal input, unit select (only units that convert exactly),
 * and quick serving multipliers.
 */
export function QuantityPicker({
  food, quantity, unit, onChange, autoFocus, onSubmit, compact,
}: {
  food: ServingInfo;
  quantity: number | null;
  unit: FoodUnit;
  onChange: (q: number | null, u: FoodUnit) => void;
  autoFocus?: boolean;
  onSubmit?: () => void;
  compact?: boolean;
}) {
  const units = allowedUnits(food);
  const step = stepFor(unit);
  const one = oneServingIn(food, unit);
  const servings = quantity !== null ? quantityFactor(food, quantity, unit) : null;

  const bump = (dir: 1 | -1) => {
    const cur = quantity ?? 0;
    const next = cleanQty(cur + dir * step);
    if (next <= 0) return; // never step to zero or below
    onChange(next, unit);
  };

  // The amount the user actually typed, so switching units back and forth (g -> oz -> g)
  // converts from it instead of from a rounded value and never drifts (30 g stays 30 g).
  const origin = React.useRef<{ q: number; u: FoodUnit; shown: number; shownUnit: FoodUnit } | null>(null);
  const changeUnit = (u: FoodUnit) => {
    if (quantity === null) return onChange(null, u);
    const o = origin.current;
    const src = o && o.shown === quantity && o.shownUnit === unit ? o : { q: quantity, u: unit };
    if (src.u === u) { origin.current = null; return onChange(src.q, u); }
    const conv = convertQuantity(food, src.q, src.u, u);
    const next = conv === null ? quantity : Math.round(conv * 100) / 100 || conv;
    origin.current = { q: src.q, u: src.u, shown: next, shownUnit: u };
    onChange(next, u);
  };

  return (
    <div className="space-y-2.5">
      <div className={cn("flex items-stretch gap-2", compact && "gap-1.5")}>
        <div className="flex min-w-0 flex-1 items-stretch rounded-xl border border-line bg-bg/60 focus-within:border-peach/70">
          <button type="button" aria-label="Decrease" onClick={() => bump(-1)} className="grid w-11 shrink-0 place-items-center rounded-l-xl text-muted transition-colors hover:bg-white/5 hover:text-ink active:scale-95">
            <Minus className="h-4 w-4" />
          </button>
          <NumberInput
            aria-label="Quantity"
            value={quantity}
            onValue={(v) => onChange(v, unit)}
            autoFocus={autoFocus}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSubmit?.(); } }}
            className="h-12 min-w-0 rounded-none border-0 bg-transparent text-center text-lg font-bold focus:bg-transparent"
          />
          <button type="button" aria-label="Increase" onClick={() => bump(1)} className="grid w-11 shrink-0 place-items-center rounded-r-xl text-muted transition-colors hover:bg-white/5 hover:text-ink active:scale-95">
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <div className={cn("shrink-0", compact ? "w-28" : "w-36 sm:w-44")}>
          <NativeSelect aria-label="Unit" value={unit} onChange={(e) => changeUnit(e.target.value as FoodUnit)} className="h-12 text-sm">
            {units.map((u) => <option key={u} value={u}>{unitOptionLabel(food, u)}</option>)}
          </NativeSelect>
        </div>
      </div>
      {one !== null && (
        <div className="flex flex-wrap items-center gap-1.5">
          {MULTIPLIERS.map((m) => {
            const q = cleanQty(m * one);
            const active = quantity !== null && Math.abs(quantity - q) < 1e-9;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChange(q, unit)}
                className={cn(
                  "h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors tnum pointer-coarse:h-10 pointer-coarse:px-3",
                  active ? "border-peach bg-peach text-bg" : "border-line text-muted hover:border-muted hover:text-ink",
                )}
              >
                {m}×
              </button>
            );
          })}
          <span className="ml-1 text-xs text-muted">
            {servings !== null && quantity !== null ? <>= <span className="tnum text-ink/90">{fmtQty(servings)}</span> {unitLabel("serving", servings)}</> : "serving"}
            {gramsPerServing(food) !== null && servings !== null && unit !== "g" && (
              <> · <span className="tnum">{fmtQty(servings * gramsPerServing(food)!)}</span> g</>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
