"use client";
import * as React from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Dumbbell, Sparkles } from "lucide-react";
import { Button, Field, NumberInput, Segmented, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getSettings, updateSettings, useSettings } from "@/lib/settings";
import { usesInhaler } from "@/lib/settings-health";
import type { NutritionTargets, Settings, WeightUnit } from "@/lib/types";
import { useSignedInUser, type SignedIn } from "@/features/feedback/use-signed-in-user";
import { applyProgrammeChoice, type ProgrammeChoice } from "./programme-choice";

type Targets = Pick<NutritionTargets, "calories" | "protein" | "carbs" | "fat">;

interface Answers {
  weightUnit: WeightUnit;
  usesInhaler: boolean;
  targets: Targets;
  programme: ProgrammeChoice;
}

const STEPS = ["Units", "Targets", "Programme"] as const;

/** Reads the signed-in user's profiles.onboarded. null = unknown / not applicable. */
function useNeedsOnboarding(user: SignedIn | null): [boolean, () => void] {
  const [needs, setNeeds] = React.useState(false);
  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    void user.supabase
      .from("profiles")
      .select("onboarded")
      .eq("id", user.userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Unknown (offline, no row, error): don't nag. It is asked again on a later load.
        if (alive && !error && data && data.onboarded === false) setNeeds(true);
      });
    return () => {
      alive = false;
      setNeeds(false);
    };
  }, [user]);
  return [needs, () => setNeeds(false)];
}

async function markOnboarded(user: SignedIn): Promise<boolean> {
  // Clients may update only { onboarded } on their own row (RLS + column grant).
  const { error } = await user.supabase.from("profiles").update({ onboarded: true }).eq("id", user.userId);
  return !error;
}

/**
 * First-run wizard for signed-in accounts whose profile is not onboarded yet.
 * Renders nothing in local-only mode, when signed out, or once onboarded.
 * Mount once inside the app shell (after the local DB has bootstrapped).
 */
export function OnboardingGate() {
  const user = useSignedInUser();
  const [needs, done] = useNeedsOnboarding(user);
  const settings = useSettings();
  if (!user || !needs || !settings) return null;
  return <OnboardingWizard user={user} settings={settings} onDone={done} />;
}

function OnboardingWizard({ user, settings, onDone }: { user: SignedIn; settings: Settings; onDone: () => void }) {
  const reduce = useReducedMotion() || settings.appearance.reducedMotion === "reduce";
  const [step, setStep] = React.useState(0);
  const [dir, setDir] = React.useState(1);
  const [busy, setBusy] = React.useState(false);
  const [a, setA] = React.useState<Answers>(() => ({
    weightUnit: settings.weightUnit,
    // New installs store false; only an older settings row (the original owner) reads true.
    usesInhaler: usesInhaler(settings),
    // Only what the user already set: never invented numbers.
    targets: {
      calories: settings.nutritionTargets.calories,
      protein: settings.nutritionTargets.protein,
      carbs: settings.nutritionTargets.carbs,
      fat: settings.nutritionTargets.fat,
    },
    programme: "starter",
  }));

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  const finishOnServer = async () => {
    const ok = await markOnboarded(user);
    if (!ok) toast.warning("Saved on this device", { body: "Your account will ask again once you are back online." });
    onDone();
  };

  const skip = async () => {
    setBusy(true);
    try {
      await finishOnServer();
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    try {
      const current = await getSettings();
      await updateSettings({
        weightUnit: a.weightUnit,
        profile: { ...current.profile, usesInhaler: a.usesInhaler },
        nutritionTargets: { ...current.nutritionTargets, ...a.targets },
      });
      const programmeOk = await applyProgrammeChoice(a.programme);
      if (!programmeOk && a.programme === "starter") toast.info("The starter programme isn't on this device yet");
      await finishOnServer();
      toast.success("You're set up");
    } catch (e) {
      toast.error("Could not save", { body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const last = step === STEPS.length - 1;
  const offset = reduce ? 0 : 28;

  return (
    <Dialog.Root open onOpenChange={() => undefined}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-bg/95 backdrop-blur-md" />
        <Dialog.Content
          className="fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div aria-hidden className="pointer-events-none fixed -left-24 -top-24 h-80 w-80 rounded-full bg-rose/20 blur-3xl" />
          <div className="relative mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
            <header className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-rose to-plum text-sm font-black text-peach">D</span>
                <span className="font-bold tracking-tight">Welcome to Dusk</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void skip()}
                className="rounded-lg px-2 py-1.5 text-sm font-semibold text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                Skip for now
              </button>
            </header>

            <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Steps">
              {STEPS.map((label, i) => (
                <li key={label} aria-current={i === step ? "step" : undefined}>
                  <div className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-peach" : "bg-line")} />
                  <span className={cn("mt-1.5 block text-xs font-semibold", i === step ? "text-ink" : "text-muted")}>{label}</span>
                </li>
              ))}
            </ol>

            <div className="relative mt-6 flex-1">
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.section
                  key={step}
                  initial={{ opacity: 0, x: dir * offset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -dir * offset }}
                  transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }}
                >
                  {step === 0 && <UnitsStep a={a} setA={setA} />}
                  {step === 1 && <TargetsStep a={a} setA={setA} />}
                  {step === 2 && <ProgrammeStep a={a} setA={setA} />}
                </motion.section>
              </AnimatePresence>
            </div>

            <footer className="mt-8 flex items-center justify-between gap-3">
              {step > 0 ? (
                <Button variant="ghost" disabled={busy} onClick={() => go(step - 1)}>
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
              ) : <span />}
              {last ? (
                <Button size="lg" disabled={busy} onClick={() => void finish()} className="min-w-36">
                  <Check className="h-5 w-5" /> Finish
                </Button>
              ) : (
                <Button size="lg" disabled={busy} onClick={() => go(step + 1)} className="min-w-36">
                  Next <ArrowRight className="h-5 w-5" />
                </Button>
              )}
            </footer>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type StepProps = { a: Answers; setA: React.Dispatch<React.SetStateAction<Answers>> };

function StepTitle({ title, body }: { title: string; body: string }) {
  return (
    <div className="mb-6">
      <Dialog.Title className="text-2xl font-extrabold tracking-tight text-ink">{title}</Dialog.Title>
      <Dialog.Description className="mt-1.5 text-sm leading-relaxed text-muted">{body}</Dialog.Description>
    </div>
  );
}

function UnitsStep({ a, setA }: StepProps) {
  return (
    <>
      <StepTitle title="How do you weigh things?" body="Loads and bodyweight show in this unit. You can change it any time in Settings." />
      <div className="space-y-5">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">Weight unit</p>
          <Segmented<WeightUnit>
            className="w-full"
            value={a.weightUnit}
            onChange={(v) => setA((p) => ({ ...p, weightUnit: v }))}
            options={[{ value: "kg", label: "Kilograms (kg)" }, { value: "lb", label: "Pounds (lb)" }]}
          />
        </div>
        <div className="flex items-start justify-between gap-4 rounded-2xl border border-line/70 bg-surface/70 p-4">
          <label htmlFor="onb-inhaler" className="min-w-0">
            <span className="block text-sm font-semibold text-ink">I use a reliever inhaler</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted">Adds &ldquo;inhaler within reach&rdquo; to the safety check before each workout.</span>
          </label>
          <Switch id="onb-inhaler" checked={a.usesInhaler} onCheckedChange={(v) => setA((p) => ({ ...p, usesInhaler: v }))} />
        </div>
      </div>
    </>
  );
}

const TARGET_FIELDS: { key: keyof Targets; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

function TargetsStep({ a, setA }: StepProps) {
  return (
    <>
      <StepTitle title="Daily targets" body="Optional. Leave any box blank and Dusk simply records what you eat without a target." />
      <div className="grid grid-cols-2 gap-3">
        {TARGET_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.unit}>
            <NumberInput
              inputMode="numeric"
              decimals={false}
              min={0}
              placeholder="Not set"
              value={a.targets[f.key]}
              onValue={(v) => setA((p) => ({ ...p, targets: { ...p.targets, [f.key]: v !== null && v > 0 ? v : null } }))}
            />
          </Field>
        ))}
      </div>
    </>
  );
}

const PROGRAMMES: { value: ProgrammeChoice; title: string; body: string; icon: typeof Dumbbell }[] = [
  {
    value: "starter",
    title: "PPL Powerbuilding starter",
    body: "A ready-made push, pull, legs week for strength and size. Edit any day or exercise later.",
    icon: Dumbbell,
  },
  {
    value: "blank",
    title: "Blank slate",
    body: "No programme. Log custom workouts your way. You can switch the starter on later from the Programme page.",
    icon: Sparkles,
  },
];

function ProgrammeStep({ a, setA }: StepProps) {
  return (
    <>
      <StepTitle title="Where do you want to start?" body="Pick a starting point for your training. Nothing is deleted either way." />
      <div role="radiogroup" aria-label="Starting programme" className="space-y-3">
        {PROGRAMMES.map((p) => {
          const on = a.programme === p.value;
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setA((x) => ({ ...x, programme: p.value }))}
              className={cn(
                "flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-colors",
                on ? "border-peach/70 bg-peach/10" : "border-line/70 bg-surface/70 hover:border-muted",
              )}
            >
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", on ? "bg-peach text-bg" : "bg-elevated text-muted")}>
                <p.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{p.title}</span>
                <span className="mt-0.5 block text-sm leading-relaxed text-muted">{p.body}</span>
              </span>
              <span aria-hidden className={cn("mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border", on ? "border-peach bg-peach text-bg" : "border-line")}>
                {on && <Check className="h-3.5 w-3.5" />}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
