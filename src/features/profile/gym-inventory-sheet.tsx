"use client";
import * as React from "react";
import { Cable, Columns2, Dumbbell, Plus, RotateCcw, Weight } from "lucide-react";
import { Button, Confirm, Input, NumberInput, Sheet, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dumbbellGaps, getGym, normalizeGym, standardGym, weightRange } from "@/lib/gym";
import { useSettings } from "@/lib/settings";
import type { GymInventory, Settings, WeightUnit } from "@/lib/types";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import { saveSettings } from "./save";

type SheetProps = { open: boolean; onOpenChange: (v: boolean) => void };

/** Plate sizes offered as chips, in each unit's native sizes. */
const PLATE_CHOICES: Record<WeightUnit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
  lb: [55, 45, 35, 25, 10, 5, 2.5, 1.25],
};
const RANGE_DEFAULT: Record<WeightUnit, [number, number, number]> = { kg: [2.5, 50, 2.5], lb: [5, 100, 5] };

const show = (kg: number, unit: WeightUnit) => round(kgTo(kg, unit), 2);
const store = (v: number, unit: WeightUnit) => round(toKg(v, unit), 4);
const near = (a: number, b: number) => Math.abs(a - b) < 0.011;
const uniqSorted = (xs: number[], dir: 1 | -1) =>
  xs.reduce<number[]>((acc, v) => (acc.some((a) => near(a, v)) ? acc : [...acc, v]), []).sort((a, b) => (a - b) * dir);

/** Row value for the profile list, e.g. "20 kg bar · 7 plates". */
export function gymSummary(s: Pick<Settings, "gym" | "weightUnit"> | null | undefined): string {
  const g = getGym(s);
  const u = s?.weightUnit ?? "kg";
  return `${fmtNum(show(g.barKg, u), 2)} ${u} bar · ${g.platesKg.length} plates`;
}

/** Toggle chip: solid when stocked, dashed and struck through when missing. */
function Chip({ on, label, unit, onToggle }: { on: boolean; label: number; unit: WeightUnit; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "tnum rounded-lg border px-2 py-1 text-xs font-semibold transition-colors pointer-coarse:px-2.5 pointer-coarse:py-1.5",
        on ? "border-peach/45 bg-peach/12 text-ink hover:border-peach/70" : "border-dashed border-line/80 bg-transparent text-muted/70 line-through decoration-muted/50 hover:border-muted hover:text-muted",
      )}
    >
      {fmtNum(label, 2)}
      <span className="ml-0.5 font-medium text-muted">{unit}</span>
    </button>
  );
}

function UnitNumber({ id, value, onValue, unit, placeholder, className, label }: {
  id?: string; value: number | null; onValue: (v: number | null) => void; unit: WeightUnit; placeholder?: string; className?: string; label?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <NumberInput id={id} value={value} onValue={onValue} placeholder={placeholder} aria-label={label} className="h-9 pr-9" />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{unit}</span>
    </div>
  );
}

function SectionTitle({ icon: Icon, children, aside }: { icon: React.ElementType; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
      <Icon className="h-4 w-4 text-muted" aria-hidden />
      {children}
      {aside && <span className="tnum font-normal text-muted">· {aside}</span>}
    </h4>
  );
}

/**
 * The user's gym: bar, plates, dumbbells, cables and Smith machine. Loads, progression and the
 * plate calculator snap to what is stocked here. Edited in the display unit, stored in kg.
 */
export function GymInventorySheet({ open, onOpenChange }: SheetProps) {
  const s = useSettings();
  const unit: WeightUnit = s?.weightUnit ?? "kg";
  const [draft, setDraft] = React.useState<GymInventory | null>(null);
  /** Dumbbell weights shown as chips (kg): stocked ones plus gaps / removed ones, so they can be toggled back. */
  const [dbChoices, setDbChoices] = React.useState<number[]>([]);
  const [customPlate, setCustomPlate] = React.useState<number | null>(null);
  const [range, setRange] = React.useState<[number | null, number | null, number | null]>(RANGE_DEFAULT[unit]);
  const [confirmReset, setConfirmReset] = React.useState(false);
  /** Bar and jump as typed (display unit), so a field can be cleared while typing. */
  const [typed, setTyped] = React.useState<{ bar: number | null; jump: number | null }>({ bar: null, jump: null });

  const load = (g: GymInventory) => {
    setDraft(g);
    setDbChoices(uniqSorted([...g.dumbbellsKg, ...dumbbellGaps(g.dumbbellsKg)], 1));
    setTyped({ bar: show(g.barKg, unit), jump: show(g.smallestBarbellJumpKg, unit) });
  };

  // Start a fresh draft each time the sheet opens (adjusted during render, no effect pass).
  const [wasOpen, setWasOpen] = React.useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && s) {
      load(getGym(s));
      setRange(RANGE_DEFAULT[unit]);
      setCustomPlate(null);
    }
  }
  if (open && s && !draft) load(getGym(s));

  const g = draft ?? getGym(s);
  const set = (patch: Partial<GymInventory>) => setDraft({ ...g, ...patch });

  // ---- plates
  const plateChips = uniqSorted([...PLATE_CHOICES[unit].map((p) => store(p, unit)), ...g.platesKg], -1);
  const hasPlate = (kg: number) => g.platesKg.some((p) => near(p, kg));
  const togglePlate = (kg: number) =>
    set({ platesKg: hasPlate(kg) ? g.platesKg.filter((p) => !near(p, kg)) : uniqSorted([...g.platesKg, kg], -1) });
  const addPlate = () => {
    if (customPlate === null || !(customPlate > 0)) return;
    const kg = store(customPlate, unit);
    if (!hasPlate(kg)) set({ platesKg: uniqSorted([...g.platesKg, kg], -1) });
    setCustomPlate(null);
  };

  // ---- dumbbells
  const hasDb = (kg: number) => g.dumbbellsKg.some((d) => near(d, kg));
  const toggleDb = (kg: number) =>
    set({ dumbbellsKg: hasDb(kg) ? g.dumbbellsKg.filter((d) => !near(d, kg)) : uniqSorted([...g.dumbbellsKg, kg], 1) });
  const [from, to, step] = range;
  const filled = from !== null && to !== null && step !== null ? weightRange(from, to, step) : [];
  const fill = () => {
    if (!filled.length) return;
    const kg = filled.map((v) => store(v, unit));
    set({ dumbbellsKg: kg });
    setDbChoices(kg);
  };
  const missing = g.dumbbellsKg.length ? dbChoices.filter((d) => !hasDb(d) && d > g.dumbbellsKg[0] && d < g.dumbbellsKg[g.dumbbellsKg.length - 1]) : [];

  const minPlateJump = g.platesKg.length ? Math.min(...g.platesKg) * 2 : null;
  const valid = g.platesKg.length > 0 && g.dumbbellsKg.length > 0 && typed.bar !== null && typed.jump !== null && typed.jump > 0;

  const save = async () => {
    if (!valid) return;
    const clean = normalizeGym(g);
    await saveSettings(() => ({ gym: clean }));
    onOpenChange(false);
  };
  const reset = async () => {
    const std = standardGym(unit);
    await saveSettings(() => ({ gym: std }));
    load(std);
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title="Gym inventory"
        description="What your gym stocks. Loads and the plate calculator snap to it."
        footer={
          <>
            <Button variant="ghost" className="mr-auto" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset
            </Button>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={!valid}>Save</Button>
          </>
        }
      >
        <div className="space-y-6 pt-1">
          {/* barbell */}
          <section>
            <SectionTitle icon={Weight}>Barbell</SectionTitle>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="gym-bar" className="text-xs text-muted">Bar weight</label>
                <UnitNumber
                  id="gym-bar"
                  unit={unit}
                  value={typed.bar}
                  onValue={(v) => {
                    setTyped({ ...typed, bar: v });
                    if (v !== null) set({ barKg: store(v, unit) });
                  }}
                  className="mt-1"
                />
              </div>
              <div>
                <label htmlFor="gym-jump" className="text-xs text-muted">Smallest jump</label>
                <UnitNumber
                  id="gym-jump"
                  unit={unit}
                  value={typed.jump}
                  onValue={(v) => {
                    setTyped({ ...typed, jump: v });
                    if (v !== null && v > 0) set({ smallestBarbellJumpKg: store(v, unit) });
                  }}
                  className="mt-1"
                />
              </div>
            </div>
            {minPlateJump !== null && !near(minPlateJump, g.smallestBarbellJumpKg) && (
              <p className="mt-1.5 text-xs text-muted">
                Your smallest pair adds {fmtNum(show(minPlateJump, unit), 2)} {unit}.{" "}
                <button type="button" className="font-semibold text-peach underline-offset-2 hover:underline" onClick={() => {
                  set({ smallestBarbellJumpKg: minPlateJump });
                  setTyped({ ...typed, jump: show(minPlateJump, unit) });
                }}>
                  Use that
                </button>
              </p>
            )}

            <p className="mt-4 text-xs text-muted">Plates <span className="text-muted/70">· tap to mark what you have</span></p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {plateChips.map((p) => <Chip key={p} on={hasPlate(p)} label={show(p, unit)} unit={unit} onToggle={() => togglePlate(p)} />)}
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <UnitNumber unit={unit} value={customPlate} onValue={setCustomPlate} placeholder="Other" label={`Custom plate in ${unit}`} className="w-28" />
              <Button variant="outline" size="sm" onClick={addPlate} disabled={customPlate === null || !(customPlate > 0)}>
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add plate
              </Button>
            </div>
            {g.platesKg.length === 0 && <p className="mt-2 text-xs text-warn">Pick at least one plate.</p>}
          </section>

          {/* dumbbells */}
          <section>
            <SectionTitle icon={Dumbbell} aside="per hand">Dumbbells</SectionTitle>
            <div className="mt-2.5 rounded-xl border border-line/60 bg-bg/40 p-3">
              <p className="text-xs text-muted">Quick fill a range</p>
              <div className="mt-2 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                <UnitNumber unit={unit} value={from} onValue={(v) => setRange([v, to, step])} label={`From, ${unit}`} placeholder="From" />
                <UnitNumber unit={unit} value={to} onValue={(v) => setRange([from, v, step])} label={`To, ${unit}`} placeholder="To" />
                <UnitNumber unit={unit} value={step} onValue={(v) => setRange([from, to, v])} label={`Step, ${unit}`} placeholder="Step" />
                <Button variant="secondary" size="sm" onClick={fill} disabled={!filled.length}>Fill</Button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">From · to · step. Then tap any weight your rack is missing.</p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {dbChoices.map((d) => <Chip key={d} on={hasDb(d)} label={show(d, unit)} unit={unit} onToggle={() => toggleDb(d)} />)}
            </div>
            {missing.length > 0 && (
              <p className="mt-2 text-xs text-warn">
                Missing {missing.map((m) => `${fmtNum(show(m, unit), 2)}`).join(", ")} {unit}: progression jumps over them.
              </p>
            )}
            {g.dumbbellsKg.length === 0 && <p className="mt-2 text-xs text-warn">Keep at least one dumbbell.</p>}
          </section>

          {/* cables + smith */}
          <section className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="gym-cables" className="flex items-center gap-2 text-sm font-semibold text-ink"><Cable className="h-4 w-4 text-muted" aria-hidden />Cables</label>
                <Switch id="gym-cables" checked={g.hasCables} onCheckedChange={(v) => set({ hasCables: v })} />
              </div>
              {g.hasCables ? (
                <Input
                  value={g.cableNote ?? ""}
                  onChange={(e) => set({ cableNote: e.target.value })}
                  placeholder="Note, e.g. uneven stack"
                  aria-label="Cable note"
                  maxLength={120}
                  className="mt-2.5 h-9 text-xs"
                />
              ) : (
                <p className="mt-1 text-xs text-muted">No cable stations.</p>
              )}
            </div>
            <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="gym-smith" className="flex items-center gap-2 text-sm font-semibold text-ink"><Columns2 className="h-4 w-4 text-muted" aria-hidden />Smith machine</label>
                <Switch id="gym-smith" checked={g.hasSmith} onCheckedChange={(v) => set({ hasSmith: v })} />
              </div>
              {g.hasSmith ? (
                <>
                  <UnitNumber
                    unit={unit}
                    value={g.smithBarKg === null ? null : show(g.smithBarKg, unit)}
                    onValue={(v) => set({ smithBarKg: v === null || !(v > 0) ? null : store(v, unit) })}
                    placeholder="Bar weight"
                    label={`Smith bar weight in ${unit}, optional`}
                    className="mt-2.5"
                  />
                  <p className="mt-1.5 text-[11px] text-muted">{g.smithBarKg === null ? "Unknown is fine: log the plates only." : "Smith sets are still logged as plates only."}</p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted">No Smith machine.</p>
              )}
            </div>
          </section>

          <section>
            <label htmlFor="gym-machines" className="text-xs text-muted">Other machines</label>
            <Input
              id="gym-machines"
              value={g.machinesNote ?? ""}
              onChange={(e) => set({ machinesNote: e.target.value })}
              placeholder="Optional, e.g. leg press, hack squat"
              maxLength={200}
              className="mt-1 h-9 text-sm"
            />
          </section>
        </div>
      </Sheet>

      <Confirm
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset to a standard gym?"
        body={
          unit === "kg"
            ? "20 kg bar, plates 25 to 1.25 kg, dumbbells 2.5 to 50 kg in 2.5 kg steps, cables and a Smith machine. Your current inventory is replaced."
            : "45 lb bar, plates 45 to 2.5 lb, dumbbells 5 to 100 lb in 5 lb steps, cables and a Smith machine. Your current inventory is replaced."
        }
        confirmLabel="Reset"
        danger
        onConfirm={reset}
      />
    </>
  );
}
