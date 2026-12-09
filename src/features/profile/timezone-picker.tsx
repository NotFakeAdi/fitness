"use client";
import * as React from "react";
import { Check, ChevronRight, Globe2, LocateFixed, Search } from "lucide-react";
import { Button, Sheet, inputClass } from "@/components/ui";
import { DEFAULT_TZ, formatTime } from "@/lib/time";
import { cn } from "@/lib/cn";
import { useNow } from "./hooks";

let zonesCache: string[] | null = null;

/** Every IANA zone this browser knows, plus the default and UTC. */
function allZones(extra: string[]): string[] {
  if (!zonesCache) {
    let list: string[] = [];
    try {
      const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
      list = intl.supportedValuesOf?.("timeZone") ?? [];
    } catch {
      list = [];
    }
    zonesCache = list;
  }
  return Array.from(new Set([...extra, DEFAULT_TZ, "UTC", ...zonesCache])).sort((a, b) => a.localeCompare(b));
}

function offsetOf(tz: string, at: number): string {
  try {
    const part = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(new Date(at))
      .find((p) => p.type === "timeZoneName")?.value;
    return part === "GMT" ? "GMT+0" : part ?? "";
  } catch {
    return "";
  }
}

export const prettyZone = (tz: string) => tz.replace(/_/g, " ").replace(/\//g, " / ");

export function deviceZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

export function TimezonePicker({ value, onChange }: { value: string; onChange: (tz: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const now = useNow();
  const device = deviceZone();

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex w-full items-center gap-3 rounded-xl border border-line bg-bg/60 p-3 text-left transition-colors hover:border-muted/60"
        aria-haspopup="dialog"
        aria-label={`Timezone: ${value}. Change`}
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Globe2 className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{prettyZone(value)}</span>
          <span className="tnum block text-xs text-muted">
            {now ? <>{offsetOf(value, now)} · {formatTime(new Date(now), value)} there now</> : offsetOf(value, 0)}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
      {device && device !== value && (
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onChange(device)}>
          <LocateFixed className="h-3.5 w-3.5" aria-hidden />
          Use this device&apos;s zone ({prettyZone(device)})
        </Button>
      )}
      <ZoneSheet open={open} onOpenChange={setOpen} value={value} now={now} onPick={(tz) => { onChange(tz); setOpen(false); }} />
    </div>
  );
}

function ZoneSheet({ open, onOpenChange, value, now, onPick }: {
  open: boolean; onOpenChange: (v: boolean) => void; value: string; now: number; onPick: (tz: string) => void;
}) {
  const [q, setQ] = React.useState("");
  const zones = React.useMemo(
    () => (open ? allZones([value]).map((tz) => ({ tz, label: prettyZone(tz), offset: offsetOf(tz, now) })) : []),
    [open, value, now],
  );
  const query = q.trim().toLowerCase().replace(/[\s_/]+/g, " ");
  const filtered = query
    ? zones.filter((z) => z.label.toLowerCase().replace(/\s*\/\s*/g, " ").includes(query) || z.offset.toLowerCase().includes(query))
    : zones;
  const listId = React.useId();

  return (
    <Sheet open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setQ(""); }} title="Timezone" description="Days are filed under the date in this zone.">
      <div className="sticky top-0 z-10 -mx-5 bg-surface px-5 pb-3 pt-1">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && filtered[0]) onPick(filtered[0].tz); }}
            placeholder="Search city, region or GMT+5:30"
            aria-label="Search timezones"
            aria-controls={listId}
            className={cn(inputClass, "pl-9")}
          />
        </div>
        <p className="mt-2 text-xs text-muted" aria-live="polite">{filtered.length} zone{filtered.length === 1 ? "" : "s"}</p>
      </div>
      <ul id={listId} className="space-y-0.5" aria-label="Timezones">
        {filtered.map((z) => {
          const selected = z.tz === value;
          return (
            <li key={z.tz}>
              <button
                type="button"
                onClick={() => onPick(z.tz)}
                aria-pressed={selected}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                  selected ? "bg-peach/12 text-peach" : "text-ink hover:bg-white/5",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{z.label}</span>
                <span className={cn("tnum shrink-0 text-xs", selected ? "text-peach" : "text-muted")}>{z.offset}</span>
                <Check className={cn("h-4 w-4 shrink-0", selected ? "opacity-100" : "opacity-0")} aria-hidden />
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && <li className="py-8 text-center text-sm text-muted">No zone matches &ldquo;{q}&rdquo;.</li>}
      </ul>
    </Sheet>
  );
}
