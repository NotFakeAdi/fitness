"use client";
import * as React from "react";
import { Tabs as RTabs } from "radix-ui";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { FadeIn } from "./motion";

// ------------------------------------------------------------------ Segmented control

export function Segmented<T extends string>({
  value, onChange, options, className, size = "md",
}: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: "sm" | "md" }) {
  const id = React.useId();
  return (
    <div role="tablist" className={cn("inline-flex rounded-xl border border-line bg-bg/60 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative flex-1 whitespace-nowrap rounded-lg font-semibold transition-colors",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
            "pointer-coarse:min-h-10",
            value === o.value ? "text-bg" : "text-muted hover:text-ink",
          )}
        >
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-peach" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Tabs (radix, animated indicator)

export function Tabs({ value, onValueChange, tabs, children, className }: {
  value: string; onValueChange: (v: string) => void; tabs: { value: string; label: React.ReactNode }[]; children: React.ReactNode; className?: string;
}) {
  const id = React.useId();
  return (
    <RTabs.Root value={value} onValueChange={onValueChange} className={className}>
      <RTabs.List className="mb-5 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
        {tabs.map((t) => (
          <RTabs.Trigger key={t.value} value={t.value} className="relative flex min-h-10 shrink-0 items-center px-3 pb-1.5 pt-1 text-sm font-semibold text-muted transition-colors hover:text-ink data-[state=active]:text-ink">
            {t.label}
            {value === t.value && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-peach" />}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {children}
    </RTabs.Root>
  );
}
export const TabPanel = ({ value, children }: { value: string; children: React.ReactNode }) => (
  <RTabs.Content value={value} className="outline-none">
    <FadeIn>{children}</FadeIn>
  </RTabs.Content>
);
