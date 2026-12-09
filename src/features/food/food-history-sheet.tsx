"use client";
import * as React from "react";
import { ChevronRight } from "lucide-react";
import { EmptyState, Sheet, Skeleton } from "@/components/ui";
import type { DateKey, ID } from "@/lib/types";
import { formatDateKey, formatTime } from "@/lib/time";
import { fmtNum } from "@/lib/units";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { entryNutrients } from "@/lib/food/totals";
import { useFoodHistory } from "./hooks";

/** Every time a food was logged: date, quantity and the values as logged (from each snapshot). */
export function FoodHistorySheet({ open, onOpenChange, foodId, name, tz, onPickDay }: {
  open: boolean; onOpenChange: (v: boolean) => void; foodId: ID | null; name: string; tz: string; onPickDay?: (k: DateKey) => void;
}) {
  const rows = useFoodHistory(open ? foodId : null);
  const days = rows ? new Set(rows.map((r) => r.dateKey)).size : 0;
  const changed = rows ? new Set(rows.map((r) => JSON.stringify(r.snapshot.nutrients))).size > 1 : false;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={name} description="Food history">
      {rows === undefined ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState title="Never logged" body="Entries will show here each time you log this food." />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-bg/50 py-2"><div className="tnum text-lg font-bold">{rows.length}</div><div className="text-[11px] text-muted">times logged</div></div>
            <div className="rounded-xl bg-bg/50 py-2"><div className="tnum text-lg font-bold">{days}</div><div className="text-[11px] text-muted">{days === 1 ? "day" : "days"}</div></div>
          </div>
          {changed && <p className="mb-2 text-xs text-muted">The food was edited over time; each entry keeps the values it was logged with.</p>}
          <ul className="divide-y divide-line/60">
            {rows.map((e) => {
              const n = entryNutrients(e);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    disabled={!onPickDay}
                    onClick={() => onPickDay?.(e.dateKey)}
                    className="flex w-full items-center gap-3 py-2.5 text-left transition-colors enabled:hover:bg-white/[0.03]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{formatDateKey(e.dateKey, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>
                      <div className="text-xs text-muted tnum">
                        {fmtQty(e.quantity)} {unitLabel(e.unit, e.quantity)} · {formatTime(e.loggedAt, tz)}{e.group && ` · ${e.group}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tnum text-sm font-semibold">{fmtNum(n.calories, 0)} <span className="text-xs font-normal text-muted">kcal</span></div>
                      <div className="tnum text-xs text-muted">P {fmtNum(n.protein, 1)}</div>
                    </div>
                    {onPickDay && <ChevronRight className="h-4 w-4 shrink-0 text-muted" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
