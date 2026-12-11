"use client";
import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { cn } from "@/lib/cn";
import { Button, Sheet } from "@/components/ui";
import { getDb } from "@/lib/db";
import { addDays, formatDateKey, monthStart, weekStart } from "@/lib/time";
import type { DateKey } from "@/lib/types";


/** prev / next / today + calendar picker. Any past day is editable. */
export function DateNav({ value, today, onChange }: { value: DateKey; today: DateKey; onChange: (k: DateKey) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center">
      <Button size="icon" variant="ghost" aria-label="Previous day" onClick={() => onChange(addDays(value, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 min-w-0 rounded-xl px-2 text-center text-sm font-semibold hover:bg-white/5"
        aria-label="Pick a date"
      >
        {formatDateKey(value, { weekday: "long", day: "numeric", month: "short" })}
      </button>
      <Button size="icon" variant="ghost" aria-label="Next day" onClick={() => onChange(addDays(value, 1))}><ChevronRight className="h-4 w-4" /></Button>

      <CalendarSheet open={open} onOpenChange={setOpen} value={value} today={today} onPick={(k) => { onChange(k); setOpen(false); }} />
    </div>
  );
}

function CalendarSheet({ open, onOpenChange, value, today, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; value: DateKey; today: DateKey; onPick: (k: DateKey) => void }) {
  const [month, setMonth] = React.useState(monthStart(value));
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) { setPrevOpen(open); if (open) setMonth(monthStart(value)); }

  const nextMonth = (k: DateKey, n: number) => {
    const [y, m] = k.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    return d.toISOString().slice(0, 10);
  };
  const end = addDays(nextMonth(month, 1), -1);
  const gridStart = weekStart(month);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const weeks = days[35] > end ? 5 : 6;

  const logged = useLiveQuery(async () => {
    if (!open) return new Set<string>();
    const rows = await getDb().foodEntries.where("dateKey").between(gridStart, days[41], true, true).toArray();
    return new Set(rows.filter((r) => !r.deletedAt).map((r) => r.dateKey));
  }, [open, gridStart]) ?? new Set<string>();

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Pick a day">
      <div className="mx-auto max-w-sm">
        <div className="mb-3 flex items-center justify-between">
          <Button size="icon" variant="ghost" aria-label="Previous month" onClick={() => setMonth(nextMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="font-semibold">{formatDateKey(month, { month: "long", year: "numeric" })}</span>
          <Button size="icon" variant="ghost" aria-label="Next month" onClick={() => setMonth(nextMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-muted">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <div key={d} className="py-1">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.slice(0, weeks * 7).map((k) => {
            const inMonth = k >= month && k <= end;
            const sel = k === value;
            return (
              <button
                key={k}
                type="button"
                onClick={() => onPick(k)}
                aria-label={formatDateKey(k, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                aria-current={sel ? "date" : undefined}
                className={cn(
                  "relative grid aspect-square place-items-center rounded-xl text-sm tnum transition-colors",
                  sel ? "bg-peach font-bold text-bg" : k === today ? "border border-peach/60 text-ink" : "hover:bg-white/5",
                  !inMonth && !sel && "text-muted/40",
                )}
              >
                {Number(k.slice(8))}
                {logged.has(k) && <span className={cn("absolute bottom-1.5 h-1 w-1 rounded-full", sel ? "bg-bg" : "bg-peach")} />}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="outline" onClick={() => onPick(today)}>Go to today</Button>
        </div>
      </div>
    </Sheet>
  );
}
