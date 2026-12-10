"use client";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { mmss } from "./hooks";

export const REST_MIN_SEC = 15;
export const REST_MAX_SEC = 600;
export const REST_STEP_SEC = 15;

export const clampRest = (v: number) => Math.min(REST_MAX_SEC, Math.max(REST_MIN_SEC, Math.round(v / REST_STEP_SEC) * REST_STEP_SEC));

/** m:ss stepper. onStep receives a delta so rapid taps add up from the stored value. */
export function DurationStepper({
  label, hint, value, onStep, onSet, presets = [],
}: {
  label: string; hint?: string; value: number; onStep: (delta: number) => void; onSet: (sec: number) => void; presets?: number[];
}) {
  const btn =
    "grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-bg/60 text-ink transition-[background,transform] hover:bg-white/5 active:scale-95 disabled:pointer-events-none disabled:opacity-35";
  return (
    <div className="rounded-xl border border-line/60 bg-bg/30 p-3" role="group" aria-label={`${label} rest`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{label}</p>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => onStep(-REST_STEP_SEC)}
            disabled={value <= REST_MIN_SEC}
            aria-label={`${label}: ${REST_STEP_SEC} seconds less`}
          >
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <output className="tnum w-16 text-center text-xl font-bold text-ink" aria-live="polite" aria-label={`${label} rest`}>
            {mmss(value)}
          </output>
          <button
            type="button"
            className={btn}
            onClick={() => onStep(REST_STEP_SEC)}
            disabled={value >= REST_MAX_SEC}
            aria-label={`${label}: ${REST_STEP_SEC} seconds more`}
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
      {presets.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onSet(p)}
              aria-pressed={value === p}
              className={cn(
                "tnum min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors",
                value === p ? "border-peach/50 bg-peach/12 text-peach" : "border-line/70 text-muted hover:text-ink",
              )}
            >
              {mmss(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
