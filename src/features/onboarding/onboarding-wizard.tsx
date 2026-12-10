"use client";
import * as React from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button, Segmented, Switch, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getSettings, updateSettings, useSettings } from "@/lib/settings";
import { usesInhaler } from "@/lib/settings-health";
import { todayKey } from "@/lib/time";
import type { Settings, WeightUnit } from "@/lib/types";
import { useSignedInUser, type SignedIn } from "@/features/feedback/use-signed-in-user";
import { SplitChooser } from "@/features/training/split-picker";
import { templatesForDays } from "@/lib/programs/templates";
import { activityFromTrainingDays } from "@/lib/nutrition/calculator";
import { useLatestBodyweight } from "@/features/profile/hooks";
import { AdjustSection, BodyFields, GoalFields, ResultPanel } from "@/features/nutrition/calculator-form";
import { formFromSettings, formResult, logWeightIfNew, savePlan, type PlanForm } from "@/features/nutrition/plan";
import { DECIDE_LATER, applyProgrammeChoice, type ProgrammeChoice } from "./programme-choice";

interface Answers {
  weightUnit: WeightUnit;
  usesInhaler: boolean;
  /** Targets calculator inputs (body stats, activity, goal). */
  plan: PlanForm;
  /** Activity picked by hand; otherwise it follows the training days. */
  activityTouched: boolean;
  /** Days a week picked in the programme step (only filters the list of splits). */
  days: number | null;
  /** Default "later": skipping or finishing without a pick leaves the account with no programme. */
  programme: ProgrammeChoice;
}

const STEPS = ["Units", "Programme", "Targets"] as const;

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
    plan: formFromSettings(settings, null),
    activityTouched: !!settings.goals.plan,
    days: null,
    programme: DECIDE_LATER,
  }));

  // Prefill the weight from the latest weigh-in once it has loaded.
  const latest = useLatestBodyweight();
  const [weightSeeded, setWeightSeeded] = React.useState(false);
  if (!weightSeeded && latest !== undefined) {
    setWeightSeeded(true);
    if (latest && a.plan.weightKg === null) setA((p) => ({ ...p, plan: { ...p.plan, weightKg: latest.weightKg } }));
  }

  const today = todayKey(settings.timezone);
  const calc = formResult(a.plan, today);

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
    // Activity follows the days picked for the programme until set by hand.
    if (STEPS[to] === "Targets" && !a.activityTouched && a.days !== null) {
      setA((p) => ({ ...p, plan: { ...p.plan, activity: activityFromTrainingDays(p.days) } }));
    }
  };

  const finishOnServer = async () => {
    const ok = await markOnboarded(user);
    if (!ok) toast.warning("Saved on this device");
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
      });
      if (calc.result) {
        await savePlan(a.plan, calc.result);
        if (a.plan.weightKg !== null) await logWeightIfNew(a.plan.weightKg, todayKey(current.timezone));
      }
      const created = await applyProgrammeChoice(a.programme, todayKey(current.timezone));
      await finishOnServer();
      toast.success("You're set up", created ? { body: created } : undefined);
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
                <span className="font-bold tracking-tight">Dusk</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void skip()}
                className="min-h-10 rounded-lg px-2 text-sm font-semibold text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                Skip
              </button>
            </header>

            <ol className="mt-8 flex items-center gap-2" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
              {STEPS.map((label, i) => (
                <li
                  key={label}
                  aria-current={i === step ? "step" : undefined}
                  className={cn(
                    "h-2 rounded-full transition-all duration-300",
                    i === step ? "w-6 bg-peach" : i < step ? "w-2 bg-peach/60" : "w-2 bg-line",
                  )}
                >
                  <span className="sr-only">{label}</span>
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
                  {step === 1 && <ProgrammeStep a={a} setA={setA} />}
                  {step === 2 && <TargetsStep a={a} setA={setA} today={today} calc={calc} />}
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
                  <Check className="h-5 w-5" /> {calc.result ? "Looks good" : "Finish"}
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
      <Dialog.Description className="mt-1 text-sm text-muted">{body}</Dialog.Description>
    </div>
  );
}

function UnitsStep({ a, setA }: StepProps) {
  return (
    <>
      <StepTitle title="Units" body="Change any time in Settings." />
      <div className="space-y-5">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">Weight unit</p>
          <Segmented<WeightUnit>
            className="w-full"
            value={a.weightUnit}
            onChange={(v) => setA((p) => ({ ...p, weightUnit: v }))}
            options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]}
          />
        </div>
        <div className="flex items-start justify-between gap-4 rounded-2xl border border-line/70 bg-surface/70 p-4">
          <label htmlFor="onb-inhaler" className="min-w-0">
            <span className="block text-sm font-semibold text-ink">I use a reliever inhaler</span>
            <span className="mt-0.5 block text-xs text-muted">Adds a pre-workout reminder.</span>
          </label>
          <Switch id="onb-inhaler" checked={a.usesInhaler} onCheckedChange={(v) => setA((p) => ({ ...p, usesInhaler: v }))} />
        </div>
      </div>
    </>
  );
}

function TargetsStep({ a, setA, today, calc }: StepProps & { today: string; calc: ReturnType<typeof formResult> }) {
  const [adjust, setAdjust] = React.useState(false);
  const set: React.Dispatch<React.SetStateAction<PlanForm>> = (u) =>
    setA((p) => {
      const plan = typeof u === "function" ? u(p.plan) : u;
      return { ...p, plan, activityTouched: p.activityTouched || plan.activity !== p.plan.activity };
    });
  return (
    <>
      <StepTitle title="Daily targets" body="Calculated from your body and goal. Optional." />
      <div className="space-y-5">
        <BodyFields f={a.plan} set={set} unit={a.weightUnit} today={today} />
        <GoalFields f={a.plan} set={set} unit={a.weightUnit} />
        <div>
          <ResultPanel result={calc.result} problem={calc.problem} />
          {calc.result && (
            <div className="mt-2">
              <AdjustSection f={a.plan} set={set} result={calc.result} open={adjust} onOpenChange={setAdjust} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function ProgrammeStep({ a, setA }: StepProps) {
  const selected = a.programme.kind === "template" ? a.programme.templateId : null;
  return (
    <>
      <StepTitle title="Training split" body="Pick days per week, then a split." />
      <SplitChooser
        laterOption
        days={a.days}
        onDays={(d) =>
          setA((x) => ({
            ...x,
            days: d,
            // Keep the pick only if it also fits the new number of days.
            programme: x.programme.kind === "template" && templatesForDays(d).some((t) => t.id === (x.programme as { templateId: string }).templateId) ? x.programme : DECIDE_LATER,
          }))
        }
        selected={selected}
        onSelect={(id) => setA((x) => ({ ...x, programme: id ? { kind: "template", templateId: id } : DECIDE_LATER }))}
      />
    </>
  );
}
