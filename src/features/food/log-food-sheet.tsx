"use client";
import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button, Field, Input, Sheet, toast } from "@/components/ui";
import type { DateKey, Food, FoodEntry, FoodUnit } from "@/lib/types";
import { formatDateKey } from "@/lib/time";
import { nutrientsFor } from "@/lib/food/totals";
import { agoText, findRecentSame } from "@/lib/food/foods";
import { fmtQty, servingText, unitLabel } from "@/lib/food/units";
import { deleteEntries, deleteEntry, logFood, restoreEntries, updateEntry } from "@/lib/food/actions";
import { offCodeOf } from "@/lib/food/open-food-facts";
import { MacroGrid, SourceTag } from "./parts";
import { QuantityPicker } from "./quantity-picker";
import { GroupInput } from "./group-input";
import { useOpId, useRecentEntries } from "./hooks";

/** State that resets each time a sheet opens. */
export function useOpenReset<T>(open: boolean, init: () => T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [s, set] = React.useState(init);
  const [prev, setPrev] = React.useState(open);
  if (open !== prev) {
    setPrev(open);
    if (open) set(init());
  }
  return [s, set];
}

export type LogTarget = { kind: "food"; food: Food } | { kind: "entry"; entry: FoodEntry };

/** Toast with Undo after a successful log. */
export function loggedToast(title: string, ids: string[]) {
  toast.success(title, {
    action: { label: "Undo", onClick: () => void deleteEntries(ids) },
  });
}

/**
 * Log a saved food (new entry) or adjust an existing entry (quantity, unit, label, day).
 * Shows a live preview computed exactly as the diary will compute it.
 */
export function LogFoodSheet({ open, onOpenChange, target, dateKey, defaultGroup }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  target: LogTarget | null;
  dateKey: DateKey;
  defaultGroup?: string;
}) {
  const info = target?.kind === "food" ? target.food : target?.entry.snapshot;
  const [state, setState] = useOpenReset(open, () => ({
    quantity: (target?.kind === "entry" ? target.entry.quantity : target?.food.servingQty) ?? null as number | null,
    unit: (target?.kind === "entry" ? target.entry.unit : target?.food.servingUnit ?? "serving") as FoodUnit,
    group: (target?.kind === "entry" ? target.entry.group ?? "" : defaultGroup ?? ""),
    day: target?.kind === "entry" ? target.entry.dateKey : dateKey,
  }));
  const op = useOpId(open);
  const [busy, setBusy] = React.useState(false);
  const recent = useRecentEntries();

  if (!target || !info) return null;

  const preview = state.quantity !== null && state.quantity > 0 ? nutrientsFor(info, state.quantity, state.unit) : null;
  const valid = preview !== null;
  const again = target.kind === "food" && state.quantity !== null
    ? findRecentSame(recent, { foodId: target.food.id, quantity: state.quantity, unit: state.unit })
    : null;

  const submit = async () => {
    if (!valid || busy || state.quantity === null) return;
    setBusy(true);
    try {
      if (target.kind === "food") {
        const r = await logFood({ food: target.food, quantity: state.quantity, unit: state.unit, dateKey: state.day, group: state.group, clientOpId: op.id });
        if (r.status === "ok") {
          loggedToast(`Logged ${target.food.name}`, r.entries.map((e) => e.id));
          onOpenChange(false);
        } else if (r.status === "duplicate") {
          toast.info("Already logged", { body: "That tap was a repeat, so it was not logged twice." });
          onOpenChange(false);
        } else toast.error(r.reason);
      } else {
        const before = target.entry;
        await updateEntry(before, { quantity: state.quantity, unit: state.unit, group: state.group, dateKey: state.day });
        toast.success("Entry updated", {
          action: { label: "Undo", onClick: () => { void updateEntry(before, { quantity: before.quantity, unit: before.unit, group: before.group, dateKey: before.dateKey }); } },
        });
        onOpenChange(false);
      }
    } catch (e) {
      toast.error("Couldn't save", { body: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (target.kind !== "entry") return;
    await deleteEntry(target.entry.id);
    toast.info(`Removed ${target.entry.snapshot.name}`, { action: { label: "Undo", onClick: () => void restoreEntries([target.entry.id]) } });
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={info.name}
      description={
        <span className="flex flex-wrap items-center gap-1.5">
          {info.brand && <span>{info.brand} ·</span>}
          <span>{servingText(info)}</span>
          <SourceTag source={info.source} />
          {target.kind === "food" && offCodeOf(target.food) && <span className="text-info/90">Open Food Facts</span>}
          {target.kind === "entry" && target.entry.foodId && <span className="text-muted/70">· values as logged</span>}
        </span>
      }
      footer={
        <>
          {target.kind === "entry" && <Button variant="danger" className="mr-auto" onClick={remove}>Delete</Button>}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={!valid || busy} className="min-w-32">
            {target.kind === "entry" ? "Save" : again ? "Log again" : "Log"}
            {valid && preview?.calories !== null && preview && <span className="tnum opacity-75">· {Math.round(preview.calories!)} kcal</span>}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
        <QuantityPicker
          food={info}
          quantity={state.quantity}
          unit={state.unit}
          onChange={(q, u) => setState((s) => ({ ...s, quantity: q, unit: u }))}
          autoFocus
          onSubmit={submit}
        />
        <MacroGrid n={state.quantity && state.quantity > 0 ? preview : null} />
        {preview && Object.keys(preview.micros).length > 0 && (
          <p className="text-xs text-muted">Includes {Object.keys(preview.micros).length} micronutrient{Object.keys(preview.micros).length === 1 ? "" : "s"}.</p>
        )}
        {again && (
          <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Logged again? You logged {fmtQty(again.quantity)} {unitLabel(again.unit, again.quantity)} of this{" "}
              {agoText(again.createdAt)}.
            </span>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Label" hint="optional">
            <GroupInput value={state.group} onChange={(g) => setState((s) => ({ ...s, group: g }))} />
          </Field>
          <Field label="Day" hint={state.day === dateKey ? undefined : formatDateKey(state.day)}>
            <Input type="date" value={state.day} required onChange={(e) => e.target.value && setState((s) => ({ ...s, day: e.target.value }))} className="h-10 text-sm sm:w-40" />
          </Field>
        </div>
      </form>
    </Sheet>
  );
}
