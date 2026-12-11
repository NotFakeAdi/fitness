"use client";
import * as React from "react";
import { AlertTriangle, Pencil } from "lucide-react";
import { Button, Field, Input, Segmented, Sheet, toast } from "@/components/ui";
import type { DateKey, SavedMeal } from "@/lib/types";
import { agoText, findRecentSame } from "@/lib/food/foods";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { nutrientsFor } from "@/lib/food/totals";
import { logMeal, scaleMealItems } from "@/lib/food/actions";
import { MacroGrid, MacroLine } from "./parts";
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

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={meal.name}
      description={`${meal.items.length} item${meal.items.length === 1 ? "" : "s"}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy || missing || !foods} autoFocus>
            {again ? "Log again" : "Log"}
            {preview?.totals.calories != null && <span className="tnum opacity-75">· {Math.round(preview.totals.calories)} kcal</span>}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onEdit(meal)}><Pencil className="h-4 w-4" /> Edit preset</Button>
        <ul className="divide-y divide-line/60 rounded-xl border border-line/70">
          {items.map((it, i) => {
            const f = foods?.get(it.foodId);
            return (
              <li key={i} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{f ? f.name : "Missing food"}{f?.deletedAt && <span className="ml-1 text-xs font-normal text-warn">(deleted)</span>}</div>
                  <div className="text-xs text-muted tnum">{fmtQty(it.quantity)} {unitLabel(it.unit, it.quantity)}</div>
                </div>
                {f && <MacroLine n={nutrientsFor(f, it.quantity, it.unit)} className="justify-end text-right max-sm:hidden" />}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Portion</span>
          <Segmented<Portion> size="sm" value={s.portion} onChange={(v) => set((p) => ({ ...p, portion: v }))} options={PORTIONS.map((v) => ({ value: v, label: `×${v}` }))} />
        </div>
        <MacroGrid n={preview?.totals ?? null} />
        {again && (
          <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Already logged {agoText(again.createdAt)}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Label">
            <GroupInput value={s.group} onChange={(g) => set((p) => ({ ...p, group: g }))} />
          </Field>
          <Field label="Day">
            <Input type="date" value={s.day} onChange={(e) => e.target.value && set((p) => ({ ...p, day: e.target.value }))} className="h-10 text-sm sm:w-40" />
          </Field>
        </div>
      </div>
    </Sheet>
  );
}
