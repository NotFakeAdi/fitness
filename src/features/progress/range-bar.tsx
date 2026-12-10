"use client";
import * as React from "react";
import { CalendarRange, GitCompareArrows } from "lucide-react";
import { Input, Segmented, Switch } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import type { DateKey } from "@/lib/types";
import { RANGE_PRESETS, previousRange, resolveRange, type DateRange, type RangePreset } from "@/lib/progress/range";

interface RangeState {
  preset: RangePreset;
  setPreset: (p: RangePreset) => void;
  custom: DateRange;
  setCustom: (r: DateRange) => void;
  compare: boolean;
  setCompare: (v: boolean) => void;
  today: DateKey;
  /** Resolve the selected preset; "all" starts at `earliest`. */
  resolve: (earliest?: DateKey | null) => { range: DateRange; prev: DateRange };
}

const Ctx = React.createContext<RangeState | null>(null);
const STORE = "progress:range:v1";

export function RangeProvider({ children }: { children: React.ReactNode }) {
  const today = useToday();
  const [preset, setPresetState] = React.useState<RangePreset>("12w");
  const [custom, setCustomState] = React.useState<DateRange>(() => ({ start: addDays(today, -27), end: today }));
  const [compare, setCompareState] = React.useState(true);

  // Restore the last choice (per-device convenience only).
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return;
      const v = JSON.parse(raw) as { preset?: RangePreset; custom?: DateRange; compare?: boolean };
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v.preset && RANGE_PRESETS.some((p) => p.value === v.preset)) setPresetState(v.preset);
      if (v.custom?.start && v.custom?.end) setCustomState(v.custom);
      if (typeof v.compare === "boolean") setCompareState(v.compare);
    } catch { /* storage unavailable */ }
  }, []);
  const persist = (patch: Partial<{ preset: RangePreset; custom: DateRange; compare: boolean }>) => {
    try {
      const prev = JSON.parse(localStorage.getItem(STORE) ?? "{}");
      localStorage.setItem(STORE, JSON.stringify({ ...prev, ...patch }));
    } catch { /* ignore */ }
  };

  const value = React.useMemo<RangeState>(() => ({
    preset, custom, compare, today,
    setPreset: (p) => { setPresetState(p); persist({ preset: p }); },
    setCustom: (r) => { setCustomState(r); persist({ custom: r }); },
    setCompare: (v) => { setCompareState(v); persist({ compare: v }); },
    resolve: (earliest) => {
      const range = resolveRange(preset, today, { custom, earliest });
      return { range, prev: previousRange(range) };
    },
  }), [preset, custom, compare, today]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRange(): RangeState {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useRange outside RangeProvider");
  return v;
}

export const fmtRange = (r: DateRange) =>
  `${formatDateKey(r.start, { day: "numeric", month: "short", year: r.start.slice(0, 4) !== r.end.slice(0, 4) ? "numeric" : undefined })} – ${formatDateKey(r.end, { day: "numeric", month: "short", year: "numeric" })}`;

export function RangeBar({ earliest, action }: { earliest?: DateKey | null; action?: React.ReactNode }) {
  const { preset, setPreset, custom, setCustom, compare, setCompare, resolve } = useRange();
  const { range, prev } = resolve(earliest);
  return (
    <div className="mb-5 rounded-2xl border border-line/70 bg-surface/60 p-3 print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        <div className="-mx-1 min-w-0 max-w-full overflow-x-auto px-1 [scrollbar-width:none]">
          <Segmented size="sm" value={preset} onChange={setPreset} options={RANGE_PRESETS.map((p) => ({ value: p.value, label: p.label }))} />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-muted pointer-coarse:min-h-10">
            <GitCompareArrows className="h-4 w-4" />
            Compare
            <Switch checked={compare} onCheckedChange={setCompare} label="Compare with previous period" />
          </label>
          {action}
        </div>
      </div>
      {preset === "custom" && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-sm">
          <label className="min-w-0 text-xs text-muted">From
            <Input type="date" value={custom.start} max={custom.end} onChange={(e) => e.target.value && setCustom({ ...custom, start: e.target.value })} className="mt-1 h-9 text-sm" />
          </label>
          <label className="min-w-0 text-xs text-muted">To
            <Input type="date" value={custom.end} min={custom.start} onChange={(e) => e.target.value && setCustom({ ...custom, end: e.target.value })} className="mt-1 h-9 text-sm" />
          </label>
        </div>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
        <CalendarRange className="h-3.5 w-3.5" />
        <span className="text-ink/90">{fmtRange(range)}</span>
        {compare && <span>· vs {fmtRange(prev)}</span>}
      </p>
    </div>
  );
}
