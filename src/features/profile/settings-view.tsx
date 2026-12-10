"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, Bell, Database, Dumbbell, Globe2, HeartPulse, Ruler, Scale, Sparkles, Target, Timer, UserX } from "lucide-react";
import { PageHeader, Skeleton } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { SavedIndicator } from "./save";
import { mmss, useMediaQuery } from "./hooks";
import { prettyZone } from "./timezone-picker";
import { MeasurementSitesEditor } from "./measurement-sites";
import { NutritionTargetsFields, NUTRIENT_FIELDS } from "./nutrition-targets-sheet";
import { Section, type SectionDef } from "./settings-section";
import { NotificationsSection } from "./settings-notifications";
import { AccountSection, accountSummary } from "./settings-account";
import { AppearanceSection, DataSection, RestSection, TimezoneSection, TrainingSection, UnitsSection } from "./settings-sections";
import { HealthSection, healthSummary } from "@/features/health/settings-section";

type SectionId = "units" | "timezone" | "rest" | "notifications" | "training" | "appearance" | "measurements" | "nutrition" | "health" | "data" | "account";

const SECTIONS: (SectionDef & { id: SectionId })[] = [
  { id: "units", title: "Units", icon: Scale },
  { id: "timezone", title: "Timezone", icon: Globe2 },
  { id: "rest", title: "Rest timer", icon: Timer },
  { id: "notifications", title: "Notifications", icon: Bell },
  { id: "training", title: "Training", icon: Dumbbell },
  { id: "appearance", title: "Appearance", icon: Sparkles },
  { id: "measurements", title: "Measurements", icon: Ruler },
  { id: "nutrition", title: "Nutrition targets", icon: Target },
  { id: "health", title: "Apple Health", icon: HeartPulse },
  { id: "data", title: "Data", icon: Database },
  { id: "account", title: "Account", icon: UserX },
];

const isSection = (v: string): v is SectionId => SECTIONS.some((s) => s.id === v);

function summaryOf(id: SectionId, s: Settings): string {
  switch (id) {
    case "units": return `${s.weightUnit} · ${s.massUnit}`;
    case "timezone": return prettyZone(s.timezone);
    case "rest": return `${mmss(s.rest.mainSec)} · ${mmss(s.rest.compoundSec)} · ${mmss(s.rest.isolationSec)}`;
    case "notifications": {
      const on = Object.values(s.notifications).filter(Boolean).length;
      return `${on} of 3 on`;
    }
    case "training": return [s.training.wakeLock !== false && "screen on", s.training.showRirInput && "RIR", s.training.showPrevious && "previous"].filter(Boolean).join(" · ") || "Minimal";
    case "appearance": return { system: "Motion: system", reduce: "Reduced motion", full: "Full motion" }[s.appearance.reducedMotion];
    case "measurements": return `${s.measurementSites.length} site${s.measurementSites.length === 1 ? "" : "s"}`;
    case "nutrition": {
      const n = NUTRIENT_FIELDS.filter((f) => s.nutritionTargets[f.key] !== null).length;
      return n === 0 ? "Not set" : `${n} of ${NUTRIENT_FIELDS.length} set`;
    }
    case "health": return healthSummary();
    case "data": return "Backup & sync";
    case "account": return accountSummary();
  }
}

// ------------------------------------------------------------------ page

export function SettingsView() {
  const s = useSettings();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [open, setOpen] = React.useState<Set<SectionId>>(() => {
    const h = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    return new Set(isSection(h) ? [h] : []);
  });
  const [active, setActive] = React.useState<SectionId>(() => {
    const h = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    return isSection(h) ? h : "units";
  });
  const loaded = !!s;

  // Deep links: /profile/settings#rest scrolls to (and on mobile opens) that section.
  React.useEffect(() => {
    if (!loaded) return;
    const h = window.location.hash.slice(1);
    if (!isSection(h)) return;
    const t = setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: "start" }), 60);
    return () => clearTimeout(t);
  }, [loaded]);

  // Hash changes after load (in-app links to #rest, back/forward) select that section too.
  React.useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.slice(1);
      if (!isSection(h)) return;
      setActive(h);
      setOpen((prev) => (prev.has(h) ? prev : new Set(prev).add(h)));
      setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: "start" }), 60);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const toggle = (id: SectionId) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Desktop: the side nav works like tabs, showing one section at a time.
  const jump = (id: SectionId) => {
    setActive(id);
    window.scrollTo({ top: 0 });
    history.replaceState(null, "", `#${id}`);
  };

  if (!s) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-9 w-40" />
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Settings"
        actions={
          <Link href="/profile" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Profile
          </Link>
        }
      />

      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        {desktop && (
          <nav aria-label="Settings sections" className="sticky top-10 self-start">
            <ul className="space-y-0.5">
              {SECTIONS.map((sec) => {
                const on = active === sec.id;
                return (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      onClick={(e) => { e.preventDefault(); jump(sec.id); }}
                      aria-current={on ? "true" : undefined}
                      className={cn(
                        "relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors",
                        on ? "text-ink" : "text-muted hover:bg-white/5 hover:text-ink",
                      )}
                    >
                      {on && <motion.span layoutId="settings-nav" className="absolute inset-0 rounded-xl bg-elevated" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                      <sec.icon className={cn("relative h-4 w-4", on && "text-peach")} />
                      <span className="relative">{sec.title}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        <div className="min-w-0 space-y-3 lg:space-y-5">
          {SECTIONS.filter((sec) => !desktop || sec.id === active).map((sec) => (
            <Section
              key={sec.id}
              def={sec}
              summary={summaryOf(sec.id, s)}
              desktop={desktop}
              open={desktop || open.has(sec.id)}
              onToggle={() => toggle(sec.id)}
            >
              <SectionBody id={sec.id} s={s} />
            </Section>
          ))}
        </div>
      </div>
      <SavedIndicator />
    </>
  );
}

function SectionBody({ id, s }: { id: SectionId; s: Settings }) {
  switch (id) {
    case "units": return <UnitsSection s={s} />;
    case "timezone": return <TimezoneSection s={s} />;
    case "rest": return <RestSection s={s} />;
    case "notifications": return <NotificationsSection s={s} />;
    case "training": return <TrainingSection s={s} />;
    case "appearance": return <AppearanceSection s={s} />;
    case "measurements": return <MeasurementSitesEditor sites={s.measurementSites} />;
    case "nutrition": return <NutritionTargetsFields />;
    case "health": return <HealthSection />;
    case "data": return <DataSection />;
    case "account": return <AccountSection />;
  }
}
