import Link from "next/link";
import {
  ArrowRight, Calculator, Check, Download, Dumbbell, Lock, Timer, TrendingUp, Users, UtensilsCrossed, WifiOff,
} from "lucide-react";

/*
 * Landing sections. Server components only: static markup, no data, no client hooks.
 * Class strings are written out here (not buttonClass) because the UI primitives are
 * client modules and their helpers can't be called while rendering on the server.
 */

const primaryCta =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-peach px-6 text-base font-semibold text-bg transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.97]";



export function BrandMark() {
  return (
    <span
      aria-hidden
      className="grid h-8 w-8 place-items-center rounded-lg bg-plum text-sm font-bold text-peach"
    >
      D
    </span>
  );
}

export function LandingNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/40 bg-bg/80 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="-ml-1 flex h-11 items-center gap-2.5 rounded-lg px-1" aria-label="Dusk home">
          <BrandMark />
          <span className="text-lg font-bold tracking-tight text-ink">Dusk</span>
        </Link>
        <nav aria-label="Page" className="flex items-center gap-1 sm:gap-2">
          <a href="#features" className="inline-flex min-h-10 items-center rounded-lg px-1.5 text-xs font-semibold text-muted hover:text-ink sm:px-3 sm:text-sm">Features</a>
          <a href="#privacy" className="inline-flex min-h-10 items-center rounded-lg px-1.5 text-xs font-semibold text-muted hover:text-ink sm:px-3 sm:text-sm">Privacy</a>
          <Link href="/login" className="inline-flex min-h-10 items-center whitespace-nowrap rounded-lg bg-elevated px-2.5 text-xs font-semibold sm:px-3.5 sm:text-sm text-ink ring-1 ring-line transition-colors hover:bg-white/5">
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  );
}

/** Product illustration (example content, not real data). */
function WorkoutPreview() {
  const sets = [
    { n: 1, kind: "Top", load: "80 kg", reps: "5", done: true },
    { n: 2, kind: "Back-off", load: "70 kg", reps: "8", done: true },
    { n: 3, kind: "Back-off", load: "70 kg", reps: "8", done: false },
  ];
  return (
    <figure className="relative mx-auto w-full max-w-sm" aria-label="Illustration of the workout logger">
      <div aria-hidden className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-rose/30 via-plum/30 to-transparent blur-2xl" />
      <div aria-hidden className="relative rounded-3xl border border-line bg-surface/90 p-4 shadow-2xl backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Push · Chest</p>
            <p className="mt-0.5 text-lg font-bold text-ink">Bench press</p>
          </div>
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-peach/40 bg-peach/10 px-2.5 py-1 text-xs font-bold text-peach">
            <Timer className="h-3.5 w-3.5" /> 1:48
          </span>
        </div>
        <ul className="mt-4 space-y-2">
          {sets.map((s) => (
            <li key={s.n} className="flex items-center gap-3 rounded-xl border border-line/70 bg-bg/50 px-3 py-2.5">
              <span className="tnum grid h-6 w-6 place-items-center rounded-full bg-elevated text-xs font-bold text-muted">{s.n}</span>
              <span className="w-16 text-xs font-semibold text-muted">{s.kind}</span>
              <span className="tnum flex-1 text-sm font-semibold text-ink">{s.load} × {s.reps}</span>
              <span className={s.done ? "grid h-7 w-7 place-items-center rounded-lg bg-good/20 text-good" : "grid h-7 w-7 place-items-center rounded-lg border border-line text-muted"}>
                <Check className="h-4 w-4" />
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-line/70 bg-bg/40 px-3 py-2">
          <Calculator className="h-4 w-4 shrink-0 text-muted" />
          <span className="text-xs text-muted">Per side</span>
          <span className="ml-auto flex gap-1">
            {["25", "5"].map((p) => (
              <span key={p} className="tnum rounded-md bg-elevated px-1.5 py-0.5 text-[11px] font-bold text-ink">{p}</span>
            ))}
          </span>
        </div>
      </div>
      <figcaption className="sr-only">Example only: a workout set list with a rest timer and plate calculator.</figcaption>
    </figure>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -left-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-rose/20 blur-3xl" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pb-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1 text-xs font-semibold text-muted">
            <WifiOff className="h-3.5 w-3.5 text-peach" aria-hidden /> Works offline
          </p>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">
            Training, food and progress.{" "}
            <span className="bg-gradient-to-r from-peach via-good to-ink bg-clip-text text-transparent">One log.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
            Log every set and meal, even with no signal. Synced to your private account.
          </p>
          <Link href="/login" className={`${primaryCta} mt-8`}>
            Get started <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
        <WorkoutPreview />
      </div>
    </section>
  );
}

const FEATURES = [
  { icon: Dumbbell, title: "Workout logger", body: "Auto rest timers, plate maths and last session beside every set." },
  { icon: TrendingUp, title: "Progression", body: "Next load and reps suggested after each session. You decide." },
  { icon: UtensilsCrossed, title: "Food & macros", body: "Barcode scanning, food search and saved meals." },
  { icon: Users, title: "Sharing", body: "Add friends by username and choose what they see." },
];

export function Features() {
  return (
    <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-t border-line/40">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">

        <h2 id="features-heading" className="max-w-2xl text-3xl font-bold tracking-tight text-ink">What you can track</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <li
              key={f.title}
              className="rounded-2xl border border-line/60 bg-surface p-4 sm:p-5"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-elevated text-lavender">
                <f.icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="mt-3 text-base font-semibold text-ink">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const PRIVACY = [
  { icon: Lock, label: "Private by default", detail: "Personal logs stay private unless you choose to share with friends." },
  { icon: WifiOff, label: "Works offline", detail: "Keep logging when you lose signal. Changes sync when you reconnect." },
  { icon: Download, label: "Export and delete", detail: "Download your data from Profile, or delete your account in Settings." },
];

export function Privacy() {
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className="scroll-mt-20 border-t border-line/40">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="grid gap-5 rounded-2xl border border-line/70 bg-surface p-5 sm:p-7 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-8">
          <div>
            <h2 id="privacy-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">Your data stays yours</h2>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted">Choose what you share and keep a copy of what you log.</p>
          </div>
          <ul className="divide-y divide-line/70 border-t border-line/70 lg:border-t-0">
            {PRIVACY.map(({ icon: Icon, label, detail }) => (
              <li key={label} className="flex gap-3 py-3 lg:first:pt-0">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-elevated text-lavender"><Icon className="size-4" aria-hidden /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">{label}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 px-5 py-4 sm:px-7">
          <h2 className="text-lg font-semibold tracking-tight">Start your training log</h2>
          <Link href="/login" className={primaryCta}>Get started <ArrowRight className="size-4" aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-line/40 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-1 px-5 pt-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="font-bold tracking-tight text-ink">Dusk</span>
        </div>
        <nav aria-label="Footer" className="-mx-2 flex gap-x-1 text-sm font-semibold text-muted">
          <a href="#features" className="inline-flex min-h-10 items-center rounded-lg px-2 text-xs hover:text-ink sm:text-sm">Features</a>
          <a href="#privacy" className="inline-flex min-h-10 items-center rounded-lg px-2 text-xs hover:text-ink sm:text-sm">Privacy</a>
          <Link href="/login" className="inline-flex h-10 items-center rounded-lg px-2 transition-colors hover:text-ink">Sign in</Link>
        </nav>
      </div>
    </footer>
  );
}
