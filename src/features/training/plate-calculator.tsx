"use client";
import * as React from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Disc3, Info, Minus, Plus, TriangleAlert } from "lucide-react";
import { Button, NumberInput, Segmented, Sheet } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getSettings, updateSettings, useSettings } from "@/lib/settings";
import type { Equipment, LoadType, WeightUnit } from "@/lib/types";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import {
  BAR_PRESETS, barWeightFor, plateModeFor, platesPerSide, plateStep, type BarPreset, type PlateBreakdown,
} from "@/lib/training/loads";
import { gymPrefs, trainingPatch } from "@/lib/training/prefs";
import { getGym, gymPlates } from "@/lib/gym";

// Plate colours by size rank (heaviest first), softened to sit on the Violet Dusk palette.
const PLATE_FILL = ["#e57f8a", "#a9b8f0", "#f2c27b", "#8fd1a8", "#f8f4e9", "#d48aa9", "#bdaec0"];
const PLATE_INK = ["#3a1820", "#1c2148", "#3d2a0c", "#123222", "#2a1f33", "#3a1528", "#2a1f33"];

/** Colour by the plate's rank among the gym's plates (`sizes`, heaviest first). */
function plateStyle(plate: number, sizes: readonly number[]) {
  const i = sizes.indexOf(plate);
  const rank = i === -1 ? PLATE_FILL.length - 1 : Math.min(i, PLATE_FILL.length - 1);
  return { fill: PLATE_FILL[rank], ink: PLATE_INK[rank] };
}

// ------------------------------------------------------------------ barbell drawing

const VB_W = 320;
const VB_H = 120;
const MID_Y = VB_H / 2;
const SLEEVE_IN = 108; // left collar edge (mirrored on the right)
const SLEEVE_LEN = 98;

function plateDims(plate: number, sizes: readonly number[]) {
  const max = sizes[0] ?? plate;
  const f = Math.max(0, Math.min(1, plate / max));
  return { h: 30 + 78 * Math.sqrt(f), w: 5 + 9 * Math.sqrt(f) };
}

function Barbell({ b, mode, sizes }: { b: PlateBreakdown; mode: "barbell" | "plates"; sizes: readonly number[] }) {
  const reduce = useReducedMotionConfig() ?? false;
  const dims = b.perSide.map((p) => plateDims(p, sizes));
  const gap = 1.5;
  const need = dims.reduce((a, d) => a + d.w + gap, 0);
  const scale = need > SLEEVE_LEN ? SLEEVE_LEN / need : 1;

  // Distance of each plate from the collar = widths (+ gaps) of the plates inside it.
  const placed = b.perSide.map((p, i) => {
    const w = dims[i].w * scale;
    const at = dims.slice(0, i).reduce((a, d) => a + (d.w + gap) * scale, 0);
    return { p, i, w, h: dims[i].h, at, ...plateStyle(p, sizes) };
  });

  const label = b.perSide.length
    ? `Each side: ${b.perSideGrouped.map((g) => `${g.count} × ${fmtNum(g.plate, 2)} ${b.unit}`).join(", ")}`
    : mode === "plates" ? "No plates loaded" : "Empty bar";

  return (
    <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="h-auto w-full" role="img" aria-label={label}>
      {/* shaft */}
      <rect x={SLEEVE_IN} y={MID_Y - 3} width={VB_W - SLEEVE_IN * 2} height={6} rx={3} fill="var(--muted)" opacity={mode === "plates" ? 0.35 : 0.8} />
      {/* sleeves */}
      <rect x={SLEEVE_IN - SLEEVE_LEN - 6} y={MID_Y - 5} width={SLEEVE_LEN + 6} height={10} rx={3} fill="var(--line)" />
      <rect x={VB_W - SLEEVE_IN} y={MID_Y - 5} width={SLEEVE_LEN + 6} height={10} rx={3} fill="var(--line)" />
      {/* collars */}
      <rect x={SLEEVE_IN - 2} y={MID_Y - 11} width={6} height={22} rx={2} fill="var(--muted)" />
      <rect x={VB_W - SLEEVE_IN - 4} y={MID_Y - 11} width={6} height={22} rx={2} fill="var(--muted)" />
      {placed.map(({ p, i, w, h, at, fill }) =>
        ([-1, 1] as const).map((dir) => {
          const x = dir === -1 ? SLEEVE_IN - 2 - gap - at - w : VB_W - SLEEVE_IN + 2 + gap + at;
          return (
            // Geometry lives on the plain <rect>; the motion group only slides it in
            // (motion's `x` on SVG is a transform, so it must stay a small offset).
            <motion.g
              key={`${dir}-${i}-${p}`}
              initial={reduce ? false : { opacity: 0, x: dir * 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ type: "spring", stiffness: 520, damping: 36, delay: reduce ? 0 : i * 0.03 }}
            >
              <rect
                x={x}
                y={MID_Y - h / 2}
                width={w}
                height={h}
                rx={Math.min(2.5, w / 2)}
                fill={fill}
                stroke="rgba(0,0,0,0.35)"
                strokeWidth={0.75}
              />
            </motion.g>
          );
        }),
      )}
    </svg>
  );
}

// ------------------------------------------------------------------ calculator

const barOptions = (unit: WeightUnit, gymBar: number): { value: BarPreset; label: React.ReactNode }[] => [
  // The gym inventory's bar. Named rather than weighed when it matches the light bar, so two "15 kg" never show.
  { value: "standard", label: gymBar === BAR_PRESETS.womens[unit] ? "Gym" : `${fmtNum(gymBar, 2)} ${unit}` },
  { value: "womens", label: `${BAR_PRESETS.womens[unit]} ${unit}` },
  { value: "ez", label: "EZ" },
  { value: "custom", label: "Custom" },
];

export function PlateCalculator({
  weightKg, loadType, equipment, onUse, className, ariaLabel = "Plate calculator",
}: {
  weightKg: number | null;
  loadType: LoadType;
  /** Optional: refines the mode (Smith logs plates only). Barbell is assumed for "weight". */
  equipment?: Equipment;
  /** Called with the loaded total in kg (plates only for Smith). */
  onUse?: (kg: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const settings = useSettings();
  const unit: WeightUnit = settings?.weightUnit ?? "kg";
  const mode = plateModeFor(loadType, equipment);
  // The user's own gym: its plates and its bar (the "standard" preset).
  const gym = getGym(settings);
  const sizes = gymPlates(gym, unit);
  const gymBar = barWeightFor("standard", unit, null, gym.barKg);

  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<number | null>(null);
  const [preset, setPreset] = React.useState<BarPreset>("standard");
  const [customBar, setCustomBar] = React.useState<number | null>(null); // display unit

  if (!mode) return null;

  const openSheet = () => {
    const g = gymPrefs(settings);
    setPreset(g.barPreset);
    setCustomBar(g.customBarKg === null ? null : round(kgTo(g.customBarKg, unit), 2));
    const bar = mode === "plates" ? 0 : barWeightFor(g.barPreset, unit, g.customBarKg, gym.barKg);
    setTarget(weightKg === null ? bar : round(kgTo(weightKg, unit), 2));
    setOpen(true);
  };

  // Built from the freshest stored row so quick changes never overwrite other training fields.
  const persist = (change: Parameters<typeof trainingPatch>[1]) => {
    void getSettings().then((cur) => updateSettings(trainingPatch(cur, change))).catch(() => {});
  };

  const customKg = customBar === null ? null : toKg(customBar, unit);
  const bar = mode === "plates" ? 0 : barWeightFor(preset, unit, customKg, gym.barKg);
  const b = platesPerSide(target ?? 0, { unit, bar, plates: sizes });
  const step = plateStep(unit, sizes);
  const steps = [-step * 2, -step, step, step * 2];
  const u = unit;

  const bump = (d: number) => setTarget((t) => Math.max(0, round((t ?? bar) + d, 2)));
  const use = (total: number) => {
    onUse?.(round(toKg(total, unit), 3));
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-label={ariaLabel}
        title="Plate calculator"
        className={cn(
          "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-peach active:scale-95 pointer-coarse:h-10 pointer-coarse:w-10",
          className,
        )}
      >
        <Disc3 className="h-4.5 w-4.5" />
      </button>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Plate calculator"
        description={mode === "plates" ? "Plates only, bar not counted" : undefined}
        footer={
          onUse ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
              <Button onClick={() => use(b.total)} disabled={target === null}>
                Use {fmtNum(b.total, 2)} {u}
              </Button>
            </>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {/* target + quick steps */}
          <div className="rounded-2xl border border-line bg-bg/50 p-3">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="icon" aria-label={`Minus ${fmtNum(step, 2)} ${u}`} onClick={() => bump(-step)}>
                <Minus className="h-4 w-4" />
              </Button>
              <div className="relative min-w-0 flex-1">
                <NumberInput
                  value={target}
                  onValue={setTarget}
                  aria-label={mode === "plates" ? `Plate weight in ${u}` : `Total weight in ${u}`}
                  className="h-12 pr-10 text-center text-2xl font-bold"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{u}</span>
              </div>
              <Button variant="secondary" size="icon" aria-label={`Plus ${fmtNum(step, 2)} ${u}`} onClick={() => bump(step)}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {steps.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => bump(d)}
                  className="tnum rounded-lg border border-line py-1.5 text-xs font-semibold text-muted transition-colors hover:border-muted hover:text-ink pointer-coarse:py-2"
                >
                  {d > 0 ? "+" : "−"}{fmtNum(Math.abs(d), 2)}
                </button>
              ))}
            </div>
          </div>

          {/* drawing */}
          <div className="rounded-2xl border border-line bg-[radial-gradient(ellipse_at_center,rgba(147,80,115,0.18),transparent_70%)] px-2 py-3">
            <Barbell b={b} mode={mode} sizes={sizes} />
          </div>

          {/* result */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm text-muted">
              {mode === "plates" ? "Plates" : "Loaded"}{" "}
              <span className="tnum text-lg font-bold text-ink">{fmtNum(b.total, 2)}</span> {u}
            </p>
            <p className="tnum text-sm text-muted">
              {fmtNum(b.perSideWeight, 2)} {u} per side{mode === "barbell" ? ` · bar ${fmtNum(bar, 2)}` : ""}
            </p>
          </div>

          {target === null ? null : b.belowBar ? (
            <Notice tone="warn">
              {fmtNum(b.target, 2)} {u} is lighter than the empty bar ({fmtNum(bar, 2)} {u}).
            </Notice>
          ) : !b.exact ? (
            <Notice tone="warn">
              {fmtNum(b.target, 2)} {u} can&apos;t be loaded exactly: closest below is {fmtNum(b.total, 2)} {u} ({fmtNum(b.remainder, 2)} {u} short).
              <button type="button" onClick={() => setTarget(round(b.total + step, 2))} className="ml-1 font-semibold text-peach underline-offset-2 hover:underline">
                Go up to {fmtNum(round(b.total + step, 2), 2)}
              </button>
            </Notice>
          ) : null}

          {/* per-side list */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Each side</p>
            {b.perSideGrouped.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {b.perSideGrouped.map((g) => {
                  const st = plateStyle(g.plate, sizes);
                  return (
                    <li key={g.plate} className="tnum inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated py-1 pl-1 pr-2.5 text-sm font-semibold text-ink">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[0.7rem] font-bold" style={{ background: st.fill, color: st.ink }}>
                        {fmtNum(g.plate, 2)}
                      </span>
                      × {g.count}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">{mode === "plates" ? "Nothing loaded." : "Just the bar."}</p>
            )}
          </div>

          {/* bar selector */}
          {mode === "barbell" && (
            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-ink">Bar</p>
                <Segmented
                  size="sm"
                  value={preset}
                  options={barOptions(unit, gymBar)}
                  onChange={(v) => {
                    setPreset(v);
                    persist({ barPreset: v });
                  }}
                />
              </div>
              {preset === "custom" ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="plate-calc-custom-bar" className="text-sm text-muted">Bar weight</label>
                  <div className="relative w-28">
                    <NumberInput
                      id="plate-calc-custom-bar"
                      value={customBar}
                      onValue={setCustomBar}
                      onBlur={() => persist({ customBarKg: customBar === null ? null : round(toKg(customBar, unit), 3) })}
                      placeholder={fmtNum(gymBar, 2)}
                      className="h-9 pr-9"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{u}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  {preset === "standard" ? "Your gym's bar" : BAR_PRESETS[preset].label} · {fmtNum(preset === "standard" ? gymBar : BAR_PRESETS[preset][unit], 2)} {u}
                  {BAR_PRESETS[preset].note ? ` · ${BAR_PRESETS[preset].note}` : ""}
                </p>
              )}
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}

function Notice({ tone, children }: { tone: "warn" | "info"; children: React.ReactNode }) {
  const Icon = tone === "warn" ? TriangleAlert : Info;
  return (
    <div className={cn("flex gap-2 rounded-xl border px-3 py-2 text-sm", tone === "warn" ? "border-warn/30 bg-warn/10 text-warn" : "border-info/30 bg-info/10 text-info")}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0">{children}</p>
    </div>
  );
}
