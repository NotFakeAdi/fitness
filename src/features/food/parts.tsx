"use client";
import * as React from "react";
import { motion } from "motion/react";
import { ChevronDown, Star } from "lucide-react";
import { Collapse } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Nutrients } from "@/lib/types";
import { fmtMacro, MACRO_LABEL, MACRO_UNIT } from "@/lib/food/foods";
import type { MacroKey } from "@/lib/food/totals";

/** "12 g" or "–"; values are rounded for display only. */
export function MacroText({ k, v, className, unit = true }: { k: MacroKey; v: number | null | undefined; className?: string; unit?: boolean }) {
  return (
    <span className={cn("tnum", className)}>
      {fmtMacro(k, v)}
      {unit && v !== null && v !== undefined && <span className="ml-0.5 text-muted">{k === "calories" ? " kcal" : " g"}</span>}
    </span>
  );
}

/** "+ 2 entries unknown" note under a total. Nothing when everything is known. */
export function UnknownNote({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return <span className={cn("text-[11px] font-medium text-warn", className)}>+ {n} {n === 1 ? "entry" : "entries"} unknown</span>;
}

/** Compact one-line macros: "225 kcal · P 19.5 · C – · F – · Fib –". */
export function MacroLine({ n, className, showKcal = true }: { n: Nutrients | null; className?: string; showKcal?: boolean }) {
  if (!n) return <span className={cn("text-xs text-bad", className)}>Unit not convertible</span>;
  const part = (label: string, k: MacroKey) => (
    <span className="whitespace-nowrap">
      <span className="text-muted/70">{label}</span> <span className={cn("tnum", n[k] === null ? "text-muted/60" : "text-ink/90")}>{fmtMacro(k, n[k])}</span>
    </span>
  );
  return (
    <span className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs", className)}>
      {showKcal && (
        <span className="whitespace-nowrap font-semibold text-ink">
          <span className="tnum">{fmtMacro("calories", n.calories)}</span> <span className="font-normal text-muted">kcal</span>
        </span>
      )}
      {part("P", "protein")}
      {part("C", "carbs")}
      {part("F", "fat")}
      {part("Fib", "fiber")}
    </span>
  );
}

/** Grid of the five macros for previews. */
export function MacroGrid({ n, className }: { n: Nutrients | null; className?: string }) {
  const keys: MacroKey[] = ["calories", "protein", "carbs", "fat", "fiber"];
  return (
    <div className={cn("grid grid-cols-5 gap-1.5", className)}>
      {keys.map((k) => (
        <div key={k} className="min-w-0 rounded-xl bg-bg/50 px-1.5 py-2 text-center">
          <div className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted">{k === "calories" ? "kcal" : MACRO_LABEL[k]}</div>
          <motion.div key={String(n?.[k])} initial={{ opacity: 0.4, y: 2 }} animate={{ opacity: 1, y: 0 }} className={cn("tnum mt-0.5 truncate text-sm font-bold", n?.[k] === null || !n ? "text-muted/60" : "text-ink")}>
            {n ? fmtMacro(k, n[k]) : "–"}
          </motion.div>
          {k !== "calories" && <div className="text-[10px] text-muted/70">{MACRO_UNIT[k]}</div>}
        </div>
      ))}
    </div>
  );
}

/** Animated progress ring. */
export function Ring({ value, max, size = 120, stroke = 10, children, className }: { value: number; max: number; size?: number; stroke?: number; children?: React.ReactNode; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const over = max > 0 && value > max;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeOpacity={0.6} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={over ? "var(--warn)" : "var(--peach)"}
          strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function FavButton({ on, onToggle, className }: { on: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={on ? "Remove from favourites" : "Add to favourites"}
      aria-pressed={on}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-white/5 pointer-coarse:h-10 pointer-coarse:w-10", on ? "text-peach" : "text-muted/60 hover:text-ink", className)}
    >
      <Star className={cn("h-4 w-4", on && "fill-current")} />
    </button>
  );
}

/** Small source tag. */
export function SourceTag({ source }: { source: "manual" | "label" | "imported" }) {
  return <span className="rounded-md border border-line px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted">{source}</span>;
}

/** One-line result for a quantity: big kcal, then P · C · F · Fib. */
export function ResultLine({ n, className }: { n: Nutrients | null; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-bg/40 px-3.5 py-2.5", className)} aria-live="polite">
      <span className="flex items-baseline gap-1 whitespace-nowrap">
        <span className={cn("tnum text-xl font-bold tracking-tight", !n || n.calories === null ? "text-muted/60" : "text-ink")}>{n ? fmtMacro("calories", n.calories) : "–"}</span>
        <span className="text-xs text-muted">kcal</span>
      </span>
      {n ? <MacroLine n={n} showKcal={false} className="justify-end" /> : <span className="text-xs text-muted">–</span>}
    </div>
  );
}

/** Disclosure for rarely-changed fields (label, day). */
export function MoreOptions({ summary, defaultOpen = false, children }: { summary: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-10 w-full items-center gap-2 rounded-lg text-left text-sm text-muted transition-colors hover:text-ink">
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}><div className="pt-2">{children}</div></Collapse>
    </div>
  );
}
