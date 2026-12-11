"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, MotionConfig } from "motion/react";
import { Home, Dumbbell, Apple, LineChart, User, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { bootstrap } from "@/lib/bootstrap";
import { useSettings } from "@/lib/settings";
import { Skeleton, Toaster } from "@/components/ui";
import { SyncIndicator } from "./sync-indicator";
import { ActiveWorkoutBar } from "@/features/training/active-workout-bar";
import { RegisterServiceWorker } from "./register-sw";
import { TesterTools } from "./tester-tools";
import { OnboardingGate } from "@/features/onboarding/onboarding-wizard";
import { UsernamePrompt } from "@/features/social/username-prompt";

export const NAV = [
  { href: "/dashboard", label: "Home", icon: Home, match: (p: string) => p.startsWith("/dashboard") },
  { href: "/training", label: "Training", icon: Dumbbell, match: (p: string) => p.startsWith("/training") },
  { href: "/food", label: "Food", icon: Apple, match: (p: string) => p.startsWith("/food") },
  { href: "/progress", label: "Progress", icon: LineChart, match: (p: string) => p.startsWith("/progress") },
  { href: "/profile", label: "Profile", icon: User, match: (p: string) => p.startsWith("/profile") },
] as const;

/** Desktop sidebar: the main sections plus People (reached from Profile on mobile). */
const SIDEBAR_NAV = [
  ...NAV.slice(0, 4),
  { href: "/people", label: "People", icon: Users, match: (p: string) => p.startsWith("/people") },
  NAV[4],
];

/** Mobile tabs: People has no tab of its own, so it lights up Profile. */
const tabActive = (href: string, p: string) =>
  href === "/profile" ? p.startsWith("/profile") || p.startsWith("/people") : (NAV.find((n) => n.href === href)?.match(p) ?? false);

/** Secondary links shown under each section in the desktop sidebar (People is a top-level item there). */
const SUB: Record<string, { href: string; label: string }[]> = {
  "/training": [
    { href: "/training/program", label: "Programme" },
    { href: "/training/history", label: "History" },
    { href: "/training/exercises", label: "Exercises" },
  ],
  "/food": [
    { href: "/food/foods", label: "My foods" },
    { href: "/food/meals", label: "Meal presets" },
  ],
  "/progress": [
    { href: "/progress/reports", label: "Reports" },
    { href: "/progress/calendar", label: "Calendar" },
    { href: "/progress/timeline", label: "Timeline" },
  ],
  "/profile": [
    { href: "/profile/settings", label: "Settings" },
    { href: "/profile/data", label: "Data & backup" },
  ],
};

function useBootstrap() {
  const [ready, setReady] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    bootstrap().then(() => setReady(true)).catch((e) => setError(String(e?.message ?? e)));
  }, []);
  return { ready, error };
}

function MotionPref() {
  const s = useSettings();
  React.useEffect(() => {
    const m = s?.appearance.reducedMotion ?? "system";
    if (m === "system") document.documentElement.removeAttribute("data-motion");
    else document.documentElement.setAttribute("data-motion", m);
  }, [s?.appearance.reducedMotion]);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready, error } = useBootstrap();
  const s = useSettings();
  const reduced = s?.appearance.reducedMotion;
  const focusMode = pathname.startsWith("/training/workout");
  const overviewLabel = pathname === "/dashboard" ? "Home" : pathname === "/training" ? "Training" : null;

  return (
    <MotionConfig reducedMotion={reduced === "reduce" ? "always" : reduced === "full" ? "never" : "user"}>
      <MotionPref />
      <RegisterServiceWorker />
      <div className="flex min-h-dvh">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-52 flex-col overflow-y-auto overscroll-contain border-r border-line/60 bg-[#101014] px-3.5 py-6 lg:flex">
          <Link href="/dashboard" aria-label="Dusk home" className="mb-8 flex min-h-10 items-center rounded-xl px-3">
            <span className="text-3xl font-bold tracking-tight text-peach">dusk.</span>
          </Link>
          <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
            {SIDEBAR_NAV.map((n) => {
              const active = n.match(pathname);
              const Icon = n.icon;
              return (
                <div key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
                      active ? "text-ink" : "text-muted hover:bg-white/5 hover:text-ink",
                    )}
                  >
                    {active && <motion.span layoutId="side-active" className="absolute inset-0 rounded-xl bg-plum" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                    <Icon className="relative size-[18px]" />
                    <span className="relative">{n.label}</span>
                  </Link>
                  {active && SUB[n.href] && (
                    <div className="mb-1 ml-9 mt-1 flex flex-col border-l border-line/70">
                      {SUB[n.href].map((sl) => (
                        <Link
                          key={sl.href}
                          href={sl.href}
                          className={cn(
                            "-ml-px border-l py-1.5 pl-3 text-sm transition-colors",
                            pathname.startsWith(sl.href) ? "border-peach text-ink" : "border-transparent text-muted hover:text-ink",
                          )}
                        >
                          {sl.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <SyncIndicator />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col lg:pl-52">
          {/* Mobile top bar */}
          {!focusMode && (
            <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line/30 bg-bg/85 px-2 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] backdrop-blur-lg lg:hidden">
              <Link href="/dashboard" aria-label="Dusk home" className="flex min-h-10 items-center rounded-xl px-2">
                <span className="text-2xl font-bold tracking-tight text-peach">dusk.</span>
              </Link>
              <SyncIndicator compact />
            </header>
          )}

          <main className={cn(
            "mx-auto w-full min-w-0 max-w-[75.25rem] flex-1 px-4 pt-5 sm:px-6 lg:px-7 lg:pt-5",
            focusMode ? "pb-10" : "pb-28 lg:pb-12",
            overviewLabel ? "lg:max-w-[120rem]" : !focusMode && "lg:mx-0",
          )}>
            {overviewLabel && <div className="mb-6 hidden border-b border-line/70 pb-4 text-sm font-medium text-muted lg:block" aria-hidden="true">{overviewLabel}</div>}
            {error ? (
              <div className="rounded-2xl border border-bad/40 bg-bad/10 p-5 text-sm text-bad">
                Storage unavailable: {error}. Private browsing or blocked site data can cause this.
              </div>
            ) : !ready ? (
              <div className="space-y-4" data-testid="app-booting">
                <Skeleton className="h-9 w-48" />
                <div className="grid gap-4 md:grid-cols-2">
                  <Skeleton className="h-40" />
                  <Skeleton className="h-40" />
                </div>
                <Skeleton className="h-64" />
              </div>
            ) : (
              <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
                {children}
              </motion.div>
            )}
          </main>

          {ready && !focusMode && <ActiveWorkoutBar />}

          {/* Mobile bottom nav */}
          {!focusMode && (
            <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line/60 bg-bg/90 backdrop-blur-xl lg:hidden" aria-label="Main">
              <div className="mx-auto grid max-w-lg grid-cols-5">
                {NAV.map((n) => {
                  const active = tabActive(n.href, pathname);
                  const Icon = n.icon;
                  return (
                    <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className="relative flex flex-col items-center gap-1 py-2 text-[11px] font-semibold active:scale-95">
                      <span className="relative grid h-7 w-10 place-items-center">
                        {active && <motion.span layoutId="tab-active" className="absolute inset-0 rounded-lg bg-plum" />}
                        <Icon className={cn("relative size-5 transition-colors", active ? "text-ink" : "text-muted")} />
                      </span>
                      <span className={active ? "text-ink" : "text-muted"}>{n.label}</span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      </div>
      <Toaster />
      <TesterTools />
      <OnboardingGate />
      <UsernamePrompt />
    </MotionConfig>
  );
}
