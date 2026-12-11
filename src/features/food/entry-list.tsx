"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { History, Layers, MoreHorizontal, Pencil, Repeat, Trash2, Zap } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge, Button, Menu, toast } from "@/components/ui";
import type { FoodEntry } from "@/lib/types";
import { formatTime } from "@/lib/time";
import { fmtNum } from "@/lib/units";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { entryNutrients } from "@/lib/food/totals";
import { groupEntries } from "@/lib/food/diary";
import { deleteEntries, deleteEntry, restoreEntries } from "@/lib/food/actions";
import { UnknownNote } from "./parts";

export interface EntryActions {
  onEdit: (e: FoodEntry) => void;
  onLogAgain?: (e: FoodEntry) => void;
  onHistory?: (e: FoodEntry) => void;
  onSaveAsMeal?: (entries: FoodEntry[], label: string | null) => void;
}

function EntryRow({ e, tz, showGroup, actions }: { e: FoodEntry; tz: string; showGroup: boolean; actions: EntryActions }) {
  const n = entryNutrients(e);
  const quick = e.foodId === null;
  const remove = async () => {
    await deleteEntry(e.id);
    toast.info(`Removed ${e.snapshot.name}`, { action: { label: "Undo", onClick: () => void restoreEntries([e.id]) } });
  };
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }}
      className="group flex items-center border-b border-line/60 transition-colors last:border-b-0 hover:bg-white/[0.03]"
    >
      <button type="button" onClick={() => actions.onEdit(e)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-3 text-left sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {quick && <Zap className="h-3.5 w-3.5 shrink-0 text-peach" aria-label="Quick add" />}
            <span className="break-words text-sm font-semibold text-ink">{e.snapshot.name}</span>
            {e.mealId && <Layers className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="From a preset" />}
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted">
            {!quick && <span className="tnum">{fmtQty(e.quantity)} {unitLabel(e.unit, e.quantity)}</span>}
            {e.snapshot.brand && <span className="truncate">· {e.snapshot.brand}</span>}
            {showGroup && <span className="tnum">{quick && !e.snapshot.brand ? "" : "· "}{formatTime(e.loggedAt, tz)}</span>}
            {showGroup && e.group && <Badge className="ml-0.5 max-w-32 truncate">{e.group}</Badge>}
          </div>

        </div>
        <div className="shrink-0 pt-0.5 text-right">
          <div className={cn("tnum text-sm font-bold", n.calories === null ? "text-muted/60" : "text-ink")}>{fmtNum(n.calories, 0)}</div>
          <div className="text-[11px] text-muted">kcal</div>
        </div>
      </button>
      <Button size="icon" variant="ghost" aria-label={`Edit entry ${e.snapshot.name}`} title="Edit entry" onClick={() => actions.onEdit(e)}><Pencil className="h-4 w-4" /></Button>
      <Menu
        trigger={<Button size="icon" variant="ghost" aria-label={`Actions for ${e.snapshot.name}`} className="h-9 w-9 shrink-0 pointer-coarse:h-10 pointer-coarse:w-10"><MoreHorizontal className="h-4 w-4" /></Button>}
        items={[
          ...(actions.onLogAgain && e.foodId ? [{ label: "Log again", icon: <Repeat className="h-4 w-4" />, onSelect: () => actions.onLogAgain!(e) }] : []),
          ...(actions.onHistory && e.foodId ? [{ label: "Food history", icon: <History className="h-4 w-4" />, onSelect: () => actions.onHistory!(e) }] : []),
          "separator" as const,
          { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void remove() },
        ]}
      />
    </motion.li>
  );
}

/** The day's entries: chronological, or grouped by the optional labels. */
export function EntryList({ entries, tz, grouped, actions }: { entries: FoodEntry[]; tz: string; grouped: boolean; actions: EntryActions }) {
  if (!grouped) {
    return (
      <ul className="min-w-0">
        <AnimatePresence initial={false}>
          {entries.map((e) => <EntryRow key={e.id} e={e} tz={tz} showGroup actions={actions} />)}
        </AnimatePresence>
      </ul>
    );
  }
  const groups = groupEntries(entries);
  return (
    <div className="space-y-4">
      {groups.map((g) => {
        const ids = g.entries.map((e) => e.id);
        const removeGroup = async () => {
          await deleteEntries(ids);
          toast.info(`Removed ${ids.length} entries`, { action: { label: "Undo", onClick: () => void restoreEntries(ids) } });
        };
        return (
          <section key={g.label ?? "__none"}>
            <div className="flex min-h-10 items-center gap-2 border-b border-line/60 pb-1.5">
              <span className="tnum shrink-0 text-xs text-muted">{formatTime(g.entries[0].loggedAt, tz)}</span>
              <h3 className={cn("min-w-0 flex-1 truncate text-sm font-semibold", g.label ? "text-ink" : "text-muted")}>{g.label ?? "No label"}</h3>
              <span className="tnum text-xs text-muted">
                {fmtNum(g.sum.totals.calories, 0)} kcal
                {g.sum.unknown.calories > 0 && <UnknownNote n={g.sum.unknown.calories} className="ml-1" />}
              </span>
              <Menu
                trigger={<Button size="icon" variant="ghost" className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10" aria-label={`Actions for ${g.label ?? "unlabelled entries"}`}><MoreHorizontal className="h-4 w-4" /></Button>}
                items={[
                  ...(actions.onSaveAsMeal ? [{ label: "Save as preset", icon: <Layers className="h-4 w-4" />, disabled: !g.entries.some((e) => e.foodId), onSelect: () => actions.onSaveAsMeal!(g.entries, g.label) }] : []),
                  { label: `Delete ${ids.length === 1 ? "entry" : `all ${ids.length}`}`, icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void removeGroup() },
                ]}
              />
            </div>
            <ul className="min-w-0">
              <AnimatePresence initial={false}>
                {g.entries.map((e) => <EntryRow key={e.id} e={e} tz={tz} showGroup={false} actions={actions} />)}
              </AnimatePresence>
            </ul>
          </section>
        );
      })}
    </div>
  );
}
