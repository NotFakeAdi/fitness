import Link from "next/link";
import {
  Activity, ArrowRight, Calculator, Camera, Check, ChevronDown, Database, Download, Dumbbell,
  Lock, Ruler, Scale, ScanBarcode, ShieldCheck, Timer, Trash2, TrendingUp, UtensilsCrossed, WifiOff,
} from "lucide-react";

/*
 * Landing sections. Server components only: static markup, no data, no client hooks.
 * Class strings are written out here (not buttonClass) because the UI primitives are
 * client modules and their helpers can't be called while rendering on the server.
 */

const primaryCta =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-peach px-6 text-base font-semibold text-bg shadow-[0_10px_30px_-12px_rgba(199,243,107,0.6)] transition-[background,transform] duration-150 hover:brightness-110 active:scale-[0.97]";
const secondaryCta =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-line px-6 text-base font-semibold text-ink transition-colors hover:border-muted hover:bg-white/5";

export function BrandMark({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={
        size === "lg"
          ? "grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-rose to-plum text-lg font-black text-peach shadow-lg"
          : "grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-rose to-plum text-sm font-black text-peach shadow-lg"
      }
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
          <a href="#inside" className="hidden h-10 items-center rounded-lg px-3 text-sm font-semibold text-muted transition-colors hover:text-ink sm:inline-flex">Features</a>
          <a href="#privacy" className="hidden h-10 items-center rounded-lg px-3 text-sm font-semibold text-muted transition-colors hover:text-ink sm:inline-flex">Privacy</a>
          <Link href="/login" className="inline-flex h-10 items-center rounded-lg bg-elevated px-3.5 text-sm font-semibold text-ink ring-1 ring-line transition-colors hover:border-muted">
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
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pb-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1 text-xs font-semibold text-muted">
            <WifiOff className="h-3.5 w-3.5 text-peach" aria-hidden /> Offline-first · works with no signal
          </p>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">
            Your training, food and progress.{" "}
            <span className="bg-gradient-to-r from-peach via-good to-ink bg-clip-text text-transparent">In one calm place.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Dusk logs your lifts, meals and body measurements on your device first, so it keeps working in a basement gym.
            It syncs to your private account when you are back online.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/login" className={primaryCta}>
              Get started <ArrowRight className="h-5 w-5" aria-hidden />
            </Link>
            <a href="#inside" className={secondaryCta}>
              See what&apos;s inside <ChevronDown className="h-5 w-5" aria-hidden />
            </a>
          </div>
        </div>
        <WorkoutPreview />
      </div>
    </section>
  );
}

const FEATURES = [
  {
    icon: Dumbbell,
    title: "Workout logger",
    body: "Built for the gym floor: big targets, quick entry, and it never needs a connection.",
    points: ["Rest timers that start themselves", "Plate calculator for your bar", "Previous numbers beside every set"],
  },
  {
    icon: TrendingUp,
    title: "Progression & fatigue checks",
    body: "After each programme workout Dusk suggests the next step. Nothing changes until you accept it.",
    points: ["Load and rep recommendations", "Fatigue checks before you push on", "A changelog of every edit"],
  },
  {
    icon: UtensilsCrossed,
    title: "Food & macros",
    body: "Log meals against your own targets, or leave the targets blank and just keep a record.",
    points: ["Open Food Facts search", "Barcode scanning", "Saved foods and meals"],
  },
  {
    icon: Activity,
    title: "Body progress",
    body: "Weight trends, tape measurements and progress photos, side by side with your training.",
    points: ["Bodyweight trend", "Measurements by site", "Photos stay on your device"],
  },
];

const FEATURE_ICONS_MINOR = [Scale, Ruler, Camera, ScanBarcode];

export function Features() {
  return (
    <section id="inside" className="scroll-mt-20 border-t border-line/40 bg-surface/30">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-peach">What&apos;s inside</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Everything for the work. Nothing in the way.</h2>
          <p className="mt-3 text-base leading-relaxed text-muted">Four tools that share one log, so your food and bodyweight sit next to the training they fuel.</p>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f, i) => {
            const Minor = FEATURE_ICONS_MINOR[i];
            return (
              <li key={f.title} className="group relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-[0_1px_0_rgb(255_255_255/0.04)_inset,0_12px_32px_-18px_rgb(0_0_0/0.6)]">
                <Minor aria-hidden className="pointer-events-none absolute -bottom-6 -right-6 h-32 w-32 text-white/[0.03]" />
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-rose/60 to-plum text-peach">
                  <f.icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-xl font-bold text-ink">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
                <ul className="mt-4 space-y-2">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-start gap-2 text-sm text-ink/90">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const PRIVACY = [
  { icon: Lock, title: "A private account", body: "Your log belongs to your account alone. Nothing is public. Only people you add by username can see what you choose to share." },
  { icon: WifiOff, title: "Works offline", body: "Everything is saved on your device first and syncs when a connection comes back." },
  { icon: ShieldCheck, title: "Only you can see it", body: "Row-level security in the database means each row can be read only by the account that wrote it." },
  { icon: Download, title: "Export any time", body: "One click gives you all of it as JSON or CSV. No request, no wait." },
  { icon: Trash2, title: "Delete your account", body: "Remove your account and its synced data whenever you choose." },
  { icon: Database, title: "Photos stay local", body: "Progress photos are kept on your device and are not uploaded." },
];

export function Privacy() {
  return (
    <section id="privacy" className="scroll-mt-20 border-t border-line/40">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.4fr] lg:gap-16 lg:py-24">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-peach">Privacy &amp; data ownership</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Your data stays yours.</h2>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Training and body data are personal. Dusk is built so you can take it with you, or take it away, at any time.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PRIVACY.map((p) => (
            <li key={p.title} className="flex gap-3.5 rounded-2xl border border-line/70 bg-surface/60 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-peach/10 text-peach">
                <p.icon className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink">{p.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{p.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section className="border-t border-line/40">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-plum via-surface to-bg p-8 sm:p-12">
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-rose/30 blur-3xl" />
          <h2 className="relative max-w-xl text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Start your log tonight.</h2>
          <p className="relative mt-3 max-w-xl text-base leading-relaxed text-muted">
            Sign in, pick a starter programme or a blank slate, and log your first session. Add it to your home screen and it opens like an app.
          </p>
          <Link href="/login" className={`${primaryCta} relative mt-7`}>
            Get started <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-line/40 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 pt-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <div>
            <p className="font-bold tracking-tight text-ink">Dusk</p>
            <p className="text-xs text-muted">Training, food and progress. Offline-first.</p>
          </div>
        </div>
        <nav aria-label="Footer" className="-mx-2 flex flex-wrap gap-x-1 text-sm font-semibold text-muted">
          <a href="#inside" className="inline-flex h-10 items-center rounded-lg px-2 transition-colors hover:text-ink">Features</a>
          <a href="#privacy" className="inline-flex h-10 items-center rounded-lg px-2 transition-colors hover:text-ink">Privacy</a>
          <Link href="/login" className="inline-flex h-10 items-center rounded-lg px-2 transition-colors hover:text-ink">Sign in</Link>
        </nav>
      </div>
    </footer>
  );
}
