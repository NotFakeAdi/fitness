"use client";
/** Bodies of the simpler settings sections. */
import * as React from "react";
import Link from "next/link";
import { ChevronRight, Database } from "lucide-react";
import { Segmented } from "@/components/ui";
import { SyncIndicator } from "@/components/shell/sync-indicator";
import { fmtWeight } from "@/lib/units";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { patchGroup, saveSettings } from "./save";
import { useMediaQuery } from "./hooks";
import { DurationStepper, clampRest } from "./duration-stepper";
import { TimezonePicker } from "./timezone-picker";
import { SwitchRow } from "./settings-rows";
import { GymInventorySheet, gymSummary } from "./gym-inventory-sheet";
import { workoutPrefs } from "@/lib/training/prefs";
import { useWakeLockSupported } from "@/features/training/wake-lock";
import { audioSupported, playChime, primeAudio, vibrateDone, vibrationSupported } from "@/features/training/timer-feedback";

export function UnitsSection({ s }: { s: Settings }) {
  return (
    <div className="divide-y divide-line/50">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink" id="unit-weight">Bodyweight &amp; loads</p>
          <p className="tnum mt-0.5 text-xs text-muted">Bar shows as {fmtWeight(20, s.weightUnit, 1)}</p>
        </div>
        <div role="group" aria-labelledby="unit-weight">
          <Segmented
            value={s.weightUnit}
            onChange={(v) => saveSettings(() => ({ weightUnit: v }))}
            options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink" id="unit-mass">Food amounts</p>
          <p className="mt-0.5 text-xs text-muted">Macros stay in grams</p>
        </div>
        <div role="group" aria-labelledby="unit-mass">
          <Segmented
            value={s.massUnit}
            onChange={(v) => saveSettings(() => ({ massUnit: v }))}
            options={[{ value: "g", label: "g" }, { value: "oz", label: "oz" }]}
          />
        </div>
      </div>
    </div>
  );
}

export function TimezoneSection({ s }: { s: Settings }) {
  return (
    <div>
      <TimezonePicker value={s.timezone} onChange={(tz) => saveSettings(() => ({ timezone: tz }))} />
      <p className="mt-3 text-xs text-muted">Sets the date for new entries</p>
    </div>
  );
}

export function RestSection({ s }: { s: Settings }) {
  const step = (key: "mainSec" | "compoundSec" | "isolationSec") => (delta: number) =>
    saveSettings((cur) => ({ rest: { ...cur.rest, [key]: clampRest(cur.rest[key] + delta) } }));
  const set = (key: "mainSec" | "compoundSec" | "isolationSec") => (sec: number) => patchGroup("rest", { [key]: clampRest(sec) });
  const vibrate = vibrationSupported();
  const audio = audioSupported();

  return (
    <div>
      <div className="space-y-2.5">
        <DurationStepper label="Main lifts" hint="Programme: 3–4 min" value={s.rest.mainSec} onStep={step("mainSec")} onSet={set("mainSec")} presets={[150, 180, 210, 240]} />
        <DurationStepper label="Compound accessories" hint="Programme: 2 min" value={s.rest.compoundSec} onStep={step("compoundSec")} onSet={set("compoundSec")} presets={[90, 120, 150]} />
        <DurationStepper label="Isolation" hint="Programme: 60–90 s" value={s.rest.isolationSec} onStep={step("isolationSec")} onSet={set("isolationSec")} presets={[60, 75, 90]} />
      </div>
      <p className="mt-2 text-xs text-muted">Programme rests override these</p>

      <div className="mt-4 divide-y divide-line/50 border-t border-line/60 pt-4">
        <SwitchRow id="rest-auto" title="Start automatically" description="After each completed set" checked={s.rest.autoStart} onChange={(v) => patchGroup("rest", { autoStart: v })} />
        <SwitchRow
          id="rest-sound"
          title="Sound"
          description={s.notifications.restTimer ? "Chime when rest ends" : "Muted while the rest alert is off"}
          checked={s.rest.sound}
          onChange={(v) => {
            if (v) primeAudio();
            return patchGroup("rest", { sound: v });
          }}
          extra={
            !audio ? (
              <p className="mt-1 text-xs text-warn">Not supported in this browser</p>
            ) : (
              <button type="button" onClick={() => { primeAudio(); playChime(); }} className="-my-1 inline-flex min-h-10 items-center text-xs font-semibold text-peach underline-offset-2 hover:underline">
                Preview
              </button>
            )
          }
        />
        <SwitchRow
          id="rest-vibrate"
          title="Haptics"
          description="On rest end and completed sets"
          checked={s.rest.vibrate}
          onChange={(v) => {
            if (v) vibrateDone();
            return patchGroup("rest", { vibrate: v });
          }}
          extra={!vibrate && <p className="mt-1 text-xs text-warn">Not supported in this browser</p>}
        />
      </div>
    </div>
  );
}

export function TrainingSection({ s }: { s: Settings }) {
  const wakeSupported = useWakeLockSupported();
  const [gymOpen, setGymOpen] = React.useState(false);
  return (
    <div className="divide-y divide-line/50">
      <button
        type="button"
        onClick={() => setGymOpen(true)}
        className="group flex w-full items-center justify-between gap-4 pb-3 text-left"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">Gym inventory</span>
          <span className="tnum mt-0.5 block text-xs text-muted">{gymSummary(s)}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
      <GymInventorySheet open={gymOpen} onOpenChange={setGymOpen} />
      <SwitchRow
        id="train-wake"
        title="Keep screen on"
        description="During workouts"
        checked={workoutPrefs(s).wakeLock}
        onChange={(v) => patchGroup("training", { wakeLock: v })}
        extra={!wakeSupported && <p className="mt-1 text-xs text-warn">Not supported in this browser</p>}
      />
      <SwitchRow
        id="train-rir"
        title="Show RIR input"
        description="Reps in reserve per set"
        checked={s.training.showRirInput}
        onChange={(v) => patchGroup("training", { showRirInput: v })}
      />
      <SwitchRow
        id="train-prev"
        title="Show previous performance"
        description="Last session next to each set"
        checked={s.training.showPrevious}
        onChange={(v) => patchGroup("training", { showPrevious: v })}
      />
    </div>
  );
}

const SWATCHES = [
  ["Background", "bg-bg"], ["Surface", "bg-surface"], ["Plum", "bg-plum"], ["Rose", "bg-rose"], ["Peach", "bg-peach"], ["Ivory", "bg-ivory"],
] as const;

export function AppearanceSection({ s }: { s: Settings }) {
  const systemReduces = useMediaQuery("(prefers-reduced-motion: reduce)");
  const m = s.appearance.reducedMotion;
  const effect =
    m === "system"
      ? `Device setting: ${systemReduces ? "reduced" : "full"}`
      : m === "reduce"
        ? "Minimal animation"
        : "All animations";

  return (
    <div>
      <p className="text-sm font-semibold text-ink" id="motion-label">Motion</p>
      <div className="mt-2" role="group" aria-labelledby="motion-label">
        <Segmented
          className="w-full sm:w-auto"
          value={m}
          onChange={(v) => patchGroup("appearance", { reducedMotion: v })}
          options={[{ value: "system", label: "System" }, { value: "reduce", label: "Reduce" }, { value: "full", label: "Full" }]}
        />
      </div>
      <p className="mt-2 text-xs text-muted">{effect}</p>

      <div className="mt-5 rounded-xl border border-line/60 bg-bg/40 p-3">
        <p className="text-sm font-semibold text-ink">Theme <span className="font-normal text-muted">· Violet Dusk</span></p>
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Theme colours">
          {SWATCHES.map(([name, cls]) => (
            <li key={name} className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className={cn("h-5 w-5 rounded-md border border-white/10", cls)} aria-hidden />
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function DataSection() {
  return (
    <div>
      <Link href="/profile/data" className="group flex items-center gap-3 rounded-xl border border-line/60 bg-bg/40 p-3 transition-colors hover:border-muted/60">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Database className="h-4 w-4" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">Data &amp; backup</span>
          <span className="block text-xs text-muted">Export, import, sync</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        <SyncIndicator />
      </div>
    </div>
  );
}
