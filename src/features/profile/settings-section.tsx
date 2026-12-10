"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Card, Collapse } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface SectionDef { id: string; title: string; icon: React.ComponentType<{ className?: string }> }

/** One settings card: a static header on desktop, a collapsible one on mobile. */
export function Section({ def, summary, desktop, open, onToggle, children }: {
  def: SectionDef; summary: string; desktop: boolean; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  const bodyId = `${def.id}-body`;
  const Icon = def.icon;
  const head = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Icon className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{def.title}</span>
        <span className="tnum block truncate text-xs text-muted">{summary}</span>
      </span>
    </>
  );
  return (
    <Card id={def.id} role="region" className="scroll-mt-20 p-0 sm:p-0 lg:scroll-mt-10" aria-labelledby={`${def.id}-title`}>
      {desktop ? (
        <div className="flex items-center gap-3 px-5 pt-5" id={`${def.id}-title`}>{head}</div>
      ) : (
        <button
          type="button"
          id={`${def.id}-title`}
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex w-full items-center gap-3 rounded-2xl p-4 text-left"
        >
          {head}
          <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      )}
      <div id={bodyId}>
        <Collapse open={open}>
          <div className={cn(desktop ? "px-5 pb-5 pt-4" : "border-t border-line/60 px-4 pb-4 pt-4")}>{children}</div>
        </Collapse>
      </div>
    </Card>
  );
}
