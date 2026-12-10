"use client";
import * as React from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function EmptyState({ icon, title, body, action, className }: { icon?: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-10 text-center", className)}>
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "accent" | "info"; className?: string }) {
  const tones = {
    neutral: "bg-white/6 text-muted border-line",
    good: "bg-good/12 text-good border-good/25",
    warn: "bg-warn/12 text-warn border-warn/25",
    bad: "bg-bad/12 text-bad border-bad/25",
    accent: "bg-peach/12 text-peach border-peach/25",
    info: "bg-info/12 text-info border-info/25",
  } as const;
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", tones[tone], className)}>{children}</span>;
}

export function ProgressBar({ value, max = 1, className, tone = "accent" }: { value: number; max?: number; className?: string; tone?: "accent" | "good" | "warn" | "bad" }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const color = { accent: "bg-peach", good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-bg/70", className)} role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className={cn("h-full rounded-full", color)} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

/** Smoothly animates between numeric values. Shows "–" for null. */
export function AnimatedNumber({ value, decimals = 0, className, suffix, testId }: { value: number | null | undefined; decimals?: number; className?: string; suffix?: string; testId?: string }) {
  const mv = useMotionValue(value ?? 0);
  const text = useTransform(mv, (v) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: decimals, minimumFractionDigits: 0 }).format(v));
  React.useEffect(() => {
    if (value === null || value === undefined) return;
    const c = animate(mv, value, { duration: 0.5, ease: "easeOut" });
    return () => c.stop();
  }, [value, mv]);
  if (value === null || value === undefined) return <span className={cn("tnum", className)} data-testid={testId}>–</span>;
  return (
    <span className={cn("tnum", className)} data-testid={testId}>
      <motion.span>{text}</motion.span>
      {suffix}
    </span>
  );
}

export function Stat({ label, value, unit, sub, className }: { label: React.ReactNode; value: React.ReactNode; unit?: string; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="tnum text-2xl font-bold tracking-tight text-ink">{value}</span>
        {unit && <span className="text-sm text-muted">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}
