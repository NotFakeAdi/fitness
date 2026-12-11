"use client";
import * as React from "react";
import { cn } from "@/lib/cn";

export function Card({ className, interactive, ...props }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-line/40 bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5",
        interactive && "transition-colors hover:border-muted/50 hover:bg-elevated/80",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, children, action, variant = "label" }: { className?: string; children: React.ReactNode; action?: React.ReactNode; variant?: "label" | "section" }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h3 className={cn("text-sm font-semibold", variant === "section" ? "text-ink" : "uppercase tracking-[0.08em] text-muted")}>{children}</h3>
      {/* Text-link actions ("All", "Details") get a 40px tall hit area without changing the layout. */}
      {action && <div className="contents [&>a]:-my-3 [&>a]:py-3">{action}</div>}
    </div>
  );
}
