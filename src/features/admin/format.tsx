"use client";
import { cn } from "@/lib/cn";

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Local date/time. The server and browser time zones can differ, so hydration differences are expected. */
export function When({ iso, dateOnly: onlyDate, className, empty = "Never" }: { iso: string | null | undefined; dateOnly?: boolean; className?: string; empty?: string }) {
  if (!iso) return <span className={cn("text-muted", className)}>{empty}</span>;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return <span className={cn("text-muted", className)}>{empty}</span>;
  return (
    <time dateTime={iso} title={iso} className={cn("tnum", className)} suppressHydrationWarning>
      {(onlyDate ? dateOnly : dateTime).format(d)}
    </time>
  );
}
