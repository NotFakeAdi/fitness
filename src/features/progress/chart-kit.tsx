"use client";
import * as React from "react";
import { ResponsiveContainer } from "recharts";
import { formatDateKey } from "@/lib/time";
import { cn } from "@/lib/cn";

/** Violet Dusk chart palette (CSS variables from globals.css). */
export const C = {
  c1: "var(--chart-1)",
  c2: "var(--chart-2)",
  c3: "var(--chart-3)",
  c4: "var(--chart-4)",
  c5: "var(--chart-5)",
  rose: "var(--rose)",
  muted: "var(--muted)",
  line: "var(--line)",
  bad: "var(--bad)",
  warn: "var(--warn)",
  good: "var(--good)",
};
export const SERIES = [C.c1, C.c2, C.c3, C.c4, C.c5, C.rose, C.muted, C.bad];

export const axisProps = {
  tick: { fill: "var(--muted)", fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;
export const gridProps = { stroke: "var(--line)", strokeDasharray: "3 6", vertical: false, strokeOpacity: 0.6 } as const;
export const cursorProps = { stroke: "var(--muted)", strokeOpacity: 0.35, strokeDasharray: "4 4" } as const;
export const barCursor = { fill: "rgba(255,255,255,0.04)" } as const;

export const keyToMs = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
export const msToKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const shortDate = (k: string) => formatDateKey(k, { day: "numeric", month: "short" });
export const tickDate = (ms: number) => shortDate(msToKey(ms));

/** Responsive chart frame. min-w-0 keeps grids/flex parents from overflowing on small screens. */
export function ChartBox({ height = 224, className, children, label }: { height?: number; className?: string; children: React.ReactElement; label?: string }) {
  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/** Tooltip card shell used by every chart. */
export function TooltipCard({ title, rows, foot }: { title: React.ReactNode; rows: { label: React.ReactNode; value: React.ReactNode; color?: string }[]; foot?: React.ReactNode }) {
  return (
    <div className="pointer-events-none min-w-36 max-w-64 rounded-xl border border-line bg-elevated/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
      <div className="mb-1 font-semibold text-ink">{title}</div>
      <div className="space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted">
              {r.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.color }} />}
              {r.label}
            </span>
            <span className="tnum font-semibold text-ink">{r.value}</span>
          </div>
        ))}
      </div>
      {foot && <div className="mt-1.5 border-t border-line pt-1.5 text-[11px] text-muted">{foot}</div>}
    </div>
  );
}

/**
 * Build a recharts `content` renderer from a function of the hovered data row.
 * Returning null hides the tooltip.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function tooltipFrom<T>(render: (row: T, all: any[]) => React.ReactNode) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function ContentRenderer(props: any) {
    const { active, payload } = props as { active?: boolean; payload?: { payload: T }[] };
    if (!active || !payload || payload.length === 0) return null;
    return <>{render(payload[0].payload, payload)}</>;
  };
}

export function Legend({ items, className }: { items: { label: React.ReactNode; color: string; dashed?: boolean; dot?: boolean }[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted", className)}>
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {it.dot ? (
            <span className="h-2 w-2 rounded-full" style={{ background: it.color }} />
          ) : (
            <span className="h-0 w-4 border-t-2" style={{ borderColor: it.color, borderStyle: it.dashed ? "dashed" : "solid" }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}
