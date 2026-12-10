"use client";
import * as React from "react";
import { cn } from "@/lib/cn";
import { Input } from "@/components/ui";
import { useRecentGroups } from "./hooks";

/** Suggested meal slots, shown after the user's own recent labels. */
const SLOTS = ["Breakfast", "Lunch", "Dinner", "Snack"];

/** Optional free label ("Pre-workout", "Late snack"…). No forced meal categories, just suggestions. */
export function GroupInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const own = useRecentGroups();
  const recent = React.useMemo(() => {
    const seen = new Set(own.map((g) => g.toLowerCase()));
    return [...own, ...SLOTS.filter((g) => !seen.has(g.toLowerCase()))].slice(0, 8);
  }, [own]);
  return (
    <div>
      <Input id={id} value={value} maxLength={40} placeholder="Label (optional)" onChange={(e) => onChange(e.target.value)} className="h-10 text-sm" />
      {recent.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {recent.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onChange(value === g ? "" : g)}
              className={cn("max-w-full truncate rounded-full border px-2.5 py-0.5 text-xs transition-colors", value === g ? "border-peach bg-peach/15 text-peach" : "border-line text-muted hover:text-ink")}
            >
              {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
