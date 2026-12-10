"use client";
import { Button, Field, Label, Segmented, Sheet, inputClass } from "@/components/ui";
import { useSettings, useToday } from "@/lib/settings";
import { fmtNum, kgTo, round, toKg } from "@/lib/units";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { patchGroup, saveSettings } from "./save";
import { LiveNumberInput, LiveTextInput } from "./live-inputs";
import { ageOn, cmToFtIn, useLatestBodyweight } from "./hooks";

type Sex = Settings["profile"]["sex"];
type Phase = Settings["goals"]["phase"];

const SEX_OPTIONS: { value: "unset" | "male" | "female"; label: string }[] = [
  { value: "unset", label: "Not set" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
];

export function ProfileSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const s = useSettings();
  const today = useToday();
  const p = s?.profile;
  const age = p?.birthDate ? ageOn(p.birthDate, today) : null;
  const implausibleHeight = p?.heightCm != null && (p.heightCm < 100 || p.heightCm > 250);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Personal details"
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      {p && (
        <div className="space-y-4 pt-2">
          <Field label="Name">
            <LiveTextInput
              value={p.name ?? ""}
              placeholder="Your name"
              autoComplete="name"
              maxLength={60}
              onSave={(v) => patchGroup("profile", { name: v.trim() === "" ? null : v.trim() })}
            />
          </Field>

          <Field label="Birth date" hint={age !== null ? `Age ${age}` : undefined}>
            <input
              type="date"
              className={cn(inputClass, "tnum")}
              value={p.birthDate ?? ""}
              max={today}
              min="1900-01-01"
              onChange={(e) => patchGroup("profile", { birthDate: e.target.value || null })}
            />
          </Field>

          <div>
            <Label>Sex</Label>
            <Segmented
              className="w-full"
              value={p.sex ?? "unset"}
              options={SEX_OPTIONS}
              onChange={(v) => patchGroup("profile", { sex: v === "unset" ? null : (v as Exclude<Sex, null>) })}
            />
          </div>

          <Field label="Height" hint={p.heightCm != null && !implausibleHeight ? cmToFtIn(p.heightCm) : "cm"}>
            <div className="relative">
              <LiveNumberInput
                value={p.heightCm}
                placeholder="Not set"
                aria-label="Height in centimetres"
                className="pr-12"
                onSave={(v) => patchGroup("profile", { heightCm: v })}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">cm</span>
            </div>
          </Field>
          {implausibleHeight && <p className="-mt-2 text-xs text-warn">That height looks unusual. Check it is in centimetres.</p>}
        </div>
      )}
    </Sheet>
  );
}

const PHASE_OPTIONS: { value: "unset" | "cut" | "maintain" | "gain"; label: string }[] = [
  { value: "unset", label: "Not set" },
  { value: "cut", label: "Cut" },
  { value: "maintain", label: "Maintain" },
  { value: "gain", label: "Gain" },
];

/** Applies a phase's sign to a rate magnitude. Maintain and unset carry no rate. */
function signedRate(phase: Phase, magnitude: number | null): number | null {
  if (magnitude === null) return null;
  if (phase === "cut") return -Math.abs(magnitude);
  if (phase === "gain") return Math.abs(magnitude);
  return null;
}

export function GoalsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const s = useSettings();
  const latest = useLatestBodyweight();
  const g = s?.goals;
  const unit = s?.weightUnit ?? "kg";
  const rateMag = g?.weeklyRatePct != null ? Math.abs(g.weeklyRatePct) : null;
  const rateEnabled = g?.phase === "cut" || g?.phase === "gain";
  const kgPerWeek = latest && g?.weeklyRatePct != null ? (latest.weightKg * g.weeklyRatePct) / 100 : null;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Goals"
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      {g && (
        <div className="space-y-4 pt-2">
          <div>
            <Label>Phase</Label>
            <Segmented
              className="w-full"
              size="sm"
              value={g.phase ?? "unset"}
              options={PHASE_OPTIONS}
              onChange={(v) => {
                const phase = v === "unset" ? null : (v as Exclude<Phase, null>);
                saveSettings((cur) => ({
                  goals: {
                    ...cur.goals,
                    phase,
                    weeklyRatePct: signedRate(phase, cur.goals.weeklyRatePct === null ? null : Math.abs(cur.goals.weeklyRatePct)),
                  },
                }));
              }}
            />
          </div>

          <Field label="Goal bodyweight" hint={unit}>
            <div className="relative">
              <LiveNumberInput
                value={g.bodyweightKg === null ? null : round(kgTo(g.bodyweightKg, unit), 2)}
                placeholder="Not set"
                aria-label={`Goal bodyweight in ${unit}`}
                className="pr-12"
                onSave={(v) => patchGroup("goals", { bodyweightKg: v === null ? null : toKg(v, unit) })}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
            </div>
          </Field>

          <Field
            label="Target weekly rate"
            hint={rateEnabled ? (g.phase === "cut" ? "% bodyweight lost per week" : "% bodyweight gained per week") : "Pick cut or gain first"}
          >
            <div className="relative">
              <LiveNumberInput
                value={rateMag}
                disabled={!rateEnabled}
                placeholder={rateEnabled ? "Not set" : "—"}
                aria-label="Target weekly rate of change, percent of bodyweight"
                className="pr-16 disabled:opacity-50"
                onSave={(v) => saveSettings((cur) => ({ goals: { ...cur.goals, weeklyRatePct: signedRate(cur.goals.phase, v) } }))}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">% / wk</span>
            </div>
          </Field>

          {rateEnabled && rateMag !== null && (
            <div className="space-y-1.5 text-xs text-muted">
              {kgPerWeek !== null ? (
                <p>
                  At your latest weigh-in that is about{" "}
                  <span className="tnum font-semibold text-ink">
                    {kgPerWeek > 0 ? "+" : "−"}{fmtNum(Math.abs(kgTo(kgPerWeek, unit)), 2)} {unit}
                  </span>{" "}
                  per week.
                </p>
              ) : (
                <p>Log a weigh-in to see this rate in {unit} per week.</p>
              )}
              {g.phase === "cut" && rateMag > 1 && (
                <p className="text-warn">Faster than ~1%/week. Your programme treats weight loss above ~1%/week as a deload warning sign.</p>
              )}
            </div>
          )}
          {g.phase === "maintain" && <p className="text-xs text-muted">Maintain: hold bodyweight steady, no target rate.</p>}
        </div>
      )}
    </Sheet>
  );
}
