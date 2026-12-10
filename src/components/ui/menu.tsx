"use client";
import * as React from "react";
import { DropdownMenu, Tooltip as RTooltip } from "radix-ui";
import { cn } from "@/lib/cn";

// ------------------------------------------------------------------ Dropdown menu

export function Menu({ trigger, items, align = "end" }: {
  trigger: React.ReactNode;
  items: ({ label: React.ReactNode; onSelect: () => void; danger?: boolean; icon?: React.ReactNode; disabled?: boolean } | "separator")[];
  align?: "start" | "end";
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          className="z-50 min-w-44 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-xl border border-line bg-elevated p-1 shadow-2xl data-[state=open]:animate-[menuIn_140ms_ease-out]"
        >
          {items.map((it, i) =>
            it === "separator" ? (
              <DropdownMenu.Separator key={i} className="my-1 h-px bg-line" />
            ) : (
              <DropdownMenu.Item
                key={i}
                disabled={it.disabled}
                onSelect={it.onSelect}
                className={cn(
                  "flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-white/8",
                  it.danger ? "text-bad" : "text-ink",
                )}
              >
                {it.icon}
                {it.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ------------------------------------------------------------------ Tooltip

export function Tip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  return (
    <RTooltip.Provider delayDuration={250}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content sideOffset={6} className="z-50 max-w-64 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-ink shadow-xl">
            {content}
          </RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}
