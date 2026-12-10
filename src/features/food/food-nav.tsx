"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/food", label: "Diary" },
  { href: "/food/foods", label: "My foods" },
  { href: "/food/meals", label: "Saved meals" },
];

/** Section switcher (the sidebar sub-links are desktop-only). */
export function FoodNav({ className }: { className?: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Food sections" className={cn("mb-4 flex gap-1 overflow-x-auto rounded-xl border border-line bg-bg/60 p-1 [scrollbar-width:none] sm:inline-flex", className)}>
      {LINKS.map((l) => {
        const active = l.href === "/food" ? path === "/food" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("flex-1 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-center pointer-coarse:py-2.5 text-sm font-semibold transition-colors", active ? "bg-elevated text-ink" : "text-muted hover:text-ink")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
