"use client";
import * as React from "react";
import { Button, Field, Input, NumberInput, Sheet, toast } from "@/components/ui";
import type { DateKey, FoodEntry } from "@/lib/types";
import { MACRO_LABEL, MACRO_UNIT } from "@/lib/food/foods";
import { MACRO_KEYS, type MacroKey } from "@/lib/food/totals";
import { deleteEntry, quickAdd, restoreEntries, updateEntry, updateQuickAdd } from "@/lib/food/actions";
import { GroupInput } from "./group-input";
import { MoreOptions } from "./parts";
import { formatDateKey } from "@/lib/time";
import { useOpId } from "./hooks";
import { loggedToast, useOpenReset } from "./log-food-sheet";

type Vals = Record<MacroKey, number | null>;

/**
 * Quick Add: calories/macros without a saved food. Blank fields are stored as unknown (null),
 * never 0. Pass `entry` to edit an existing quick-add entry.
 */
export function QuickAddSheet({ open, onOpenChange, dateKey, entry, defaultGroup }: {
  open: boolean; onOpenChange: (v: boolean) => void; dateKey: DateKey; entry?: FoodEntry | null; defaultGroup?: string;
}) {
  const [s, set] = useOpenReset(open, () => ({
    name: entry ? (entry.snapshot.name === "Quick add" ? "" : entry.snapshot.name) : "",
    vals: (entry
      ? { calories: entry.snapshot.nutrients.calories, protein: entry.snapshot.nutrients.protein, carbs: entry.snapshot.nutrients.carbs, fat: entry.snapshot.nutrients.fat, fiber: entry.snapshot.nutrients.fiber }
      : { calories: null, protein: null, carbs: null, fat: null, fiber: null }) as Vals,
    group: entry?.group ?? defaultGroup ?? "",
    day: entry?.dateKey ?? dateKey,
  }));
  const op = useOpId(open);
  const [busy, setBusy] = React.useState(false);
  const anyValue = MACRO_KEYS.some((k) => s.vals[k] !== null);
  const macroKcal = s.vals.protein !== null && s.vals.carbs !== null && s.vals.fat !== null ? s.vals.protein * 4 + s.vals.carbs * 4 + s.vals.fat * 9 : null;

  const submit = async () => {
    if (!anyValue || busy) return;
    setBusy(true);
    try {
      if (entry) {
        const before = entry;
        await updateQuickAdd(entry, s.name, s.vals);
        await updateEntry({ ...entry }, { group: s.group, dateKey: s.day });
        toast.success("Entry updated", {
          action: { label: "Undo", onClick: () => { void updateQuickAdd(before, before.snapshot.name, before.snapshot.nutrients).then(() => updateEntry(before, { group: before.group, dateKey: before.dateKey })); } },
        });
        onOpenChange(false);
      } else {
        const r = await quickAdd({ name: s.name, nutrients: s.vals, dateKey: s.day, group: s.group, clientOpId: op.id });
        if (r.status === "ok") { loggedToast(`Logged ${s.name.trim() || "quick add"}`, r.entries.map((e) => e.id)); onOpenChange(false); }
        else if (r.status === "duplicate") { toast.info("Already logged"); onOpenChange(false); }
        else toast.error(r.reason);
      }
    } catch (e) {
      toast.error("Couldn't save", { body: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!entry) return;
    await deleteEntry(entry.id);
    toast.info("Entry removed", { action: { label: "Undo", onClick: () => void restoreEntries([entry.id]) } });
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={entry ? "Edit quick add" : "Quick add"}
            footer={
        <>
          {entry && <Button variant="danger" className="mr-auto" onClick={remove}>Delete</Button>}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={!anyValue || busy}>{entry ? "Save" : "Log"}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
        <Field label="Name">
          <Input value={s.name} maxLength={80} placeholder="e.g. Restaurant curry" onChange={(e) => set((p) => ({ ...p, name: e.target.value }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MACRO_KEYS.map((k, i) => (
            <Field key={k} label={MACRO_LABEL[k]} hint={MACRO_UNIT[k]} className={k === "calories" ? "col-span-2 sm:col-span-1" : undefined}>
              <NumberInput
                autoFocus={i === 0}
                value={s.vals[k]}
                placeholder="unknown"
                onValue={(v) => set((p) => ({ ...p, vals: { ...p.vals, [k]: v } }))}
              />
            </Field>
          ))}
        </div>
        {macroKcal !== null && s.vals.calories !== null && Math.abs(macroKcal - s.vals.calories) > Math.max(30, s.vals.calories * 0.25) && (
          <p className="text-xs text-warn">Macros add up to ≈{Math.round(macroKcal)} kcal</p>
        )}
        <MoreOptions key={String(open)} defaultOpen={!!s.group} summary={<>{s.group || "No label"} · {formatDateKey(s.day)}</>}>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Label">
              <GroupInput value={s.group} onChange={(g) => set((p) => ({ ...p, group: g }))} />
            </Field>
            <Field label="Day">
              <Input type="date" value={s.day} onChange={(e) => e.target.value && set((p) => ({ ...p, day: e.target.value }))} className="h-10 text-sm sm:w-40" />
            </Field>
          </div>
        </MoreOptions>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
