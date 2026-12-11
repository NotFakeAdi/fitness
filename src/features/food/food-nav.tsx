"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/food", label: "Diary" },
  { href: "/food/foods", label: "My foods" },
  { href: "/food/meals", label: "Presets" },
];

/** Section switcher (the sidebar sub-links are desktop-only). */
export function FoodNav({ className }: { className?: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Food sections" className={cn("mb-4 flex gap-6 overflow-x-auto border-b border-line [scrollbar-width:none]", className)}>
      {LINKS.map((l) => {
        const active = l.href === "/food" ? path === "/food" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("whitespace-nowrap border-b-2 px-0.5 py-2.5 text-sm font-semibold transition-colors", active ? "border-lavender text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
