"use client";
import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { signed } from "./format";

/**
 * Change vs the previous period. `good` says which direction is good
 * ("up" default, "down", or "neutral" for no colour).
 */
export function Delta({ value, pct, unit, invert, neutral, none = "No comparison data", decimals = 1, className }: {
  value: number | null; pct?: number | null; unit?: string; invert?: boolean; neutral?: boolean; none?: string; decimals?: number; className?: string;
}) {
  if (value === null || Number.isNaN(value)) return <span className={cn("text-muted/80", className)}>{none}</span>;
  const dir = Math.abs(value) < 10 ** -decimals / 2 ? 0 : value > 0 ? 1 : -1;
  const good = neutral || dir === 0 ? null : (dir > 0) !== !!invert;
  const Icon = dir > 0 ? ArrowUpRight : dir < 0 ? ArrowDownRight : Minus;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", good === null ? "text-muted" : good ? "text-good" : "text-warn", className)}>
      <Icon className="h-3.5 w-3.5" />
      {signed(value, decimals)}{unit ? ` ${unit}` : ""}
      {pct !== null && pct !== undefined && <span className="ml-1 text-muted">({signed(pct, 1, "%")})</span>}
      <span className="ml-1 font-normal text-muted/80">vs prev.</span>
    </span>
  );
}

export function SectionNote({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-xs leading-relaxed text-muted", className)}>{children}</p>;
}

export function NoData({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}
