"use client";
import * as React from "react";
import { cn } from "@/lib/cn";

/** Phones: three or more header links become an even row of icon-over-label tiles instead of wrapping 2 + 1. */
const headerTiles =
  "max-[480px]:grid max-[480px]:w-full max-[480px]:grid-cols-3 max-[480px]:[&>*]:h-auto max-[480px]:[&>*]:min-h-14 max-[480px]:[&>*]:flex-col max-[480px]:[&>*]:gap-1 max-[480px]:[&>*]:px-2 max-[480px]:[&>*]:py-2 max-[480px]:[&>*]:text-xs";

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  const count = React.isValidElement<{ children?: React.ReactNode }>(actions) && actions.type === React.Fragment ? React.Children.count(actions.props.children) : 1;
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">{title}</h1>
        {/* Optional and quiet: one short line under the title. */}
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className={cn("flex flex-wrap items-center gap-2", count >= 3 && headerTiles)}>{actions}</div>}
    </div>
  );
}
