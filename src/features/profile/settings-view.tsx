"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  ArrowLeft, Bell, BellOff, BellRing, ChevronDown, ChevronRight, Database, Dumbbell, Globe2, Ruler, Scale, Sparkles, Target, Timer,
} from "lucide-react";
import { Badge, Button, Card, Collapse, PageHeader, Segmented, Skeleton, Switch, toast } from "@/components/ui";
import { SyncIndicator } from "@/components/shell/sync-indicator";
import { useSettings } from "@/lib/settings";
import { fmtWeight } from "@/lib/units";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/cn";
import { patchGroup, saveSettings, SavedIndicator } from "./save";
import { mmss, showTestNotification, useMediaQuery, useNotificationPermission, type NotifyState } from "./hooks";
import { DurationStepper, clampRest } from "./duration-stepper";
import { TimezonePicker, prettyZone } from "./timezone-picker";
import { MeasurementSitesEditor } from "./measurement-sites";
import { NutritionTargetsFields, NUTRIENT_FIELDS } from "./nutrition-targets-sheet";

type SectionId = "units" | "timezone" | "rest" | "notifications" | "training" | "appearance" | "measurements" | "nutrition" | "data";

const SECTIONS: { id: SectionId; title: string; icon: React.ComponentType<{ className?: string }>; blurb: string }[] = [
  { id: "units", title: "Units", icon: Scale, blurb: "How weights and food amounts are shown." },
  { id: "timezone", title: "Timezone", icon: Globe2, blurb: "Decides which day an entry belongs to." },
  { id: "rest", title: "Rest timer", icon: Timer, blurb: "Default rest between sets." },
  { id: "notifications", title: "Notifications", icon: Bell, blurb: "Alerts and reminders." },
  { id: "training", title: "Training", icon: Dumbbell, blurb: "What the workout screen shows." },
  { id: "appearance", title: "Appearance", icon: Sparkles, blurb: "Motion and theme." },
  { id: "measurements", title: "Measurements", icon: Ruler, blurb: "Body sites you measure." },
  { id: "nutrition", title: "Nutrition targets", icon: Target, blurb: "Daily calorie and macro targets." },
  { id: "data", title: "Data", icon: Database, blurb: "Backups and sync." },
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
    case "training": return [s.training.showRirInput && "RIR", s.training.showPrevious && "previous"].filter(Boolean).join(" · ") || "Minimal";
    case "appearance": return { system: "Motion: system", reduce: "Reduced motion", full: "Full motion" }[s.appearance.reducedMotion];
    case "measurements": return `${s.measurementSites.length} site${s.measurementSites.length === 1 ? "" : "s"}`;
    case "nutrition": {
      const n = NUTRIENT_FIELDS.filter((f) => s.nutritionTargets[f.key] !== null).length;
      return n === 0 ? "Not set" : `${n} of ${NUTRIENT_FIELDS.length} set`;
    }
    case "data": return "Export & sync";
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
  const [active, setActive] = React.useState<SectionId>("units");
  const loaded = !!s;

  // Deep links: /profile/settings#rest scrolls to (and on mobile opens) that section.
  React.useEffect(() => {
    if (!loaded) return;
    const h = window.location.hash.slice(1);
    if (!isSection(h)) return;
    const t = setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: "start" }), 60);
    return () => clearTimeout(t);
  }, [loaded]);

  // Desktop scroll-spy for the section nav.
  React.useEffect(() => {
    if (!desktop || !loaded) return;
    const els = SECTIONS.map((x) => document.getElementById(x.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit && isSection(hit.target.id)) setActive(hit.target.id);
      },
      { rootMargin: "-10% 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [desktop, loaded]);

  const toggle = (id: SectionId) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const jump = (id: SectionId) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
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
        subtitle="Changes save as you make them."
        actions={
          <Link href="/profile" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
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
          {SECTIONS.map((sec) => (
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

function Section({ def, summary, desktop, open, onToggle, children }: {
  def: (typeof SECTIONS)[number]; summary: string; desktop: boolean; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  const bodyId = `${def.id}-body`;
  const Icon = def.icon;
  const head = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Icon className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{def.title}</span>
        <span className="block truncate text-xs text-muted">{desktop ? def.blurb : summary}</span>
      </span>
    </>
  );
  return (
    <Card id={def.id} role="region" className="scroll-mt-20 p-0 sm:p-0 lg:scroll-mt-10" aria-labelledby={`${def.id}-title`}>
      {desktop ? (
        <div className="flex items-center gap-3 px-5 pt-5" id={`${def.id}-title`}>{head}</div>
      ) : (
        <button
          type="button"
          id={`${def.id}-title`}
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex w-full items-center gap-3 rounded-2xl p-4 text-left"
        >
          {head}
          <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      )}
      <div id={bodyId}>
        <Collapse open={open}>
          <div className={cn(desktop ? "px-5 pb-5 pt-4" : "border-t border-line/60 px-4 pb-4 pt-4")}>{children}</div>
        </Collapse>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ rows

function Row({ id, title, description, control, extra }: { id: string; title: string; description?: React.ReactNode; control: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-semibold text-ink">{title}</label>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        {extra}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}

function SwitchRow({ id, title, description, checked, onChange, extra }: {
  id: string; title: string; description?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; extra?: React.ReactNode;
}) {
  return <Row id={id} title={title} description={description} extra={extra} control={<Switch id={id} checked={checked} onCheckedChange={onChange} />} />;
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
    case "data": return <DataSection />;
  }
}

// ------------------------------------------------------------------ sections

function UnitsSection({ s }: { s: Settings }) {
  return (
    <div className="divide-y divide-line/50">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink" id="unit-weight">Bodyweight &amp; loads</p>
          <p className="tnum mt-0.5 text-xs text-muted">The bar shows as {fmtWeight(20, s.weightUnit, 1)}. Stored in kg either way.</p>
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
          <p className="tnum mt-0.5 text-xs text-muted">{s.massUnit === "g" ? "100 g" : "3.53 oz (100 g)"}. Macros are always in grams.</p>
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

function TimezoneSection({ s }: { s: Settings }) {
  return (
    <div>
      <TimezonePicker value={s.timezone} onChange={(tz) => saveSettings(() => ({ timezone: tz }))} />
      <p className="mt-3 text-xs text-muted">
        New entries are filed under today&apos;s date in this zone. Entries you already logged keep their date.
      </p>
    </div>
  );
}

const canVibrate = () => typeof navigator !== "undefined" && "vibrate" in navigator;

function RestSection({ s }: { s: Settings }) {
  const step = (key: "mainSec" | "compoundSec" | "isolationSec") => (delta: number) =>
    saveSettings((cur) => ({ rest: { ...cur.rest, [key]: clampRest(cur.rest[key] + delta) } }));
  const set = (key: "mainSec" | "compoundSec" | "isolationSec") => (sec: number) => patchGroup("rest", { [key]: clampRest(sec) });
  const vibrate = canVibrate();

  return (
    <div>
      <div className="space-y-2.5">
        <DurationStepper label="Main lifts" hint="Programme: 3–4 min" value={s.rest.mainSec} onStep={step("mainSec")} onSet={set("mainSec")} presets={[150, 180, 210, 240]} />
        <DurationStepper label="Compound accessories" hint="Programme: 2 min" value={s.rest.compoundSec} onStep={step("compoundSec")} onSet={set("compoundSec")} presets={[90, 120, 150]} />
        <DurationStepper label="Isolation" hint="Programme: 60–90 s" value={s.rest.isolationSec} onStep={step("isolationSec")} onSet={set("isolationSec")} presets={[60, 75, 90]} />
      </div>
      <p className="mt-2 text-xs text-muted">Defaults only. An exercise with its own rest in the programme uses that instead.</p>

      <div className="mt-4 divide-y divide-line/50 border-t border-line/60 pt-4">
        <SwitchRow id="rest-auto" title="Start automatically" description="Begin the rest timer when you complete a set." checked={s.rest.autoStart} onChange={(v) => patchGroup("rest", { autoStart: v })} />
        <SwitchRow id="rest-sound" title="Sound" description="Play a sound when rest ends." checked={s.rest.sound} onChange={(v) => patchGroup("rest", { sound: v })} />
        <SwitchRow
          id="rest-vibrate"
          title="Vibrate"
          description="Vibrate when rest ends."
          checked={s.rest.vibrate}
          onChange={(v) => patchGroup("rest", { vibrate: v })}
          extra={!vibrate && <p className="mt-1 text-xs text-warn">This browser doesn&apos;t support vibration.</p>}
        />
      </div>
    </div>
  );
}

const PERMISSION_COPY: Record<NotifyState, { tone: "good" | "warn" | "bad" | "neutral"; label: string; body: string }> = {
  granted: { tone: "good", label: "Allowed", body: "This browser will show system notifications from this app." },
  default: { tone: "neutral", label: "Not asked yet", body: "The browser asks for permission only when you turn on an alert that needs it." },
  denied: { tone: "bad", label: "Blocked", body: "Notifications are blocked for this site. Allow them in your browser's site settings, then reload." },
  unsupported: { tone: "warn", label: "Not supported", body: "This browser can't show system notifications. Alerts stay inside the app." },
};

function NotificationsSection({ s }: { s: Settings }) {
  const [perm, request] = useNotificationPermission();
  const copy = PERMISSION_COPY[perm];
  const [testing, setTesting] = React.useState(false);

  const ask = async () => {
    const r = await request();
    if (r === "granted") toast.success("Notifications allowed");
    else if (r === "denied") toast.warning("Notifications blocked", { body: "You can change this in the browser's site settings." });
  };

  return (
    <div>
      <div className="rounded-xl border border-line/60 bg-bg/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            {perm === "granted" ? <BellRing className="h-4 w-4 text-good" aria-hidden /> : <BellOff className="h-4 w-4 text-muted" aria-hidden />}
            Browser permission
            <Badge tone={copy.tone}>{copy.label}</Badge>
          </div>
          {perm === "default" && s.notifications.restTimer && (
            <Button size="sm" variant="secondary" onClick={ask}>Allow notifications</Button>
          )}
          {perm === "granted" && (
            <Button
              size="sm"
              variant="ghost"
              disabled={testing}
              onClick={async () => {
                setTesting(true);
                try { await showTestNotification(); } catch (e) {
                  toast.error("Could not show a notification", { body: e instanceof Error ? e.message : String(e) });
                } finally { setTesting(false); }
              }}
            >
              Send a test
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-muted">{copy.body}</p>
      </div>

      <div className="mt-4 divide-y divide-line/50">
        <SwitchRow
          id="notify-rest"
          title="Rest timer alert"
          description="Alert when a rest period ends. Showing it as a system notification needs browser permission; without it the alert stays in the app."
          checked={s.notifications.restTimer}
          onChange={async (v) => {
            await patchGroup("notifications", { restTimer: v });
            if (v && perm === "default") await ask();
          }}
        />
        <SwitchRow
          id="notify-weigh"
          title="Weigh-in reminder"
          description="A reminder inside the app on days you haven't weighed in."
          checked={s.notifications.weighInReminder}
          onChange={(v) => patchGroup("notifications", { weighInReminder: v })}
        />
        <SwitchRow
          id="notify-inhaler"
          title="Inhaler reminder"
          description="Check the reliever inhaler is at the bench before each workout."
          checked={s.notifications.inhalerReminder}
          onChange={(v) => patchGroup("notifications", { inhalerReminder: v })}
        />
      </div>
      <p className="mt-3 text-xs text-muted">
        There is no push server. Reminders can&apos;t reach you while the app is closed.
      </p>
    </div>
  );
}

function TrainingSection({ s }: { s: Settings }) {
  return (
    <div className="divide-y divide-line/50">
      <SwitchRow
        id="train-rir"
        title="Show RIR input"
        description="Log reps in reserve on each set."
        checked={s.training.showRirInput}
        onChange={(v) => patchGroup("training", { showRirInput: v })}
      />
      <SwitchRow
        id="train-prev"
        title="Show previous performance"
        description="Show what you lifted last time next to each set."
        checked={s.training.showPrevious}
        onChange={(v) => patchGroup("training", { showPrevious: v })}
      />
    </div>
  );
}

const SWATCHES = [
  ["Background", "bg-bg"], ["Surface", "bg-surface"], ["Plum", "bg-plum"], ["Rose", "bg-rose"], ["Peach", "bg-peach"], ["Ivory", "bg-ivory"],
] as const;

function AppearanceSection({ s }: { s: Settings }) {
  const systemReduces = useMediaQuery("(prefers-reduced-motion: reduce)");
  const m = s.appearance.reducedMotion;
  const effect =
    m === "system"
      ? `Following your device, which currently ${systemReduces ? "asks for reduced motion" : "allows full motion"}.`
      : m === "reduce"
        ? "Animations are kept to a minimum everywhere."
        : "Full animations, even if your device asks for less motion.";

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
        <p className="text-sm font-semibold text-ink">Theme: Violet Dusk</p>
        <p className="mt-0.5 text-xs text-muted">Dark, by design. It&apos;s the only theme, so there is nothing to switch.</p>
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

function DataSection() {
  return (
    <div>
      <Link href="/profile/data" className="group flex items-center gap-3 rounded-xl border border-line/60 bg-bg/40 p-3 transition-colors hover:border-muted/60">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-elevated text-peach"><Database className="h-4 w-4" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">Data &amp; backup</span>
          <span className="block text-xs text-muted">Export, import and sync live on their own page.</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        <span>Status</span>
        <SyncIndicator />
      </div>
    </div>
  );
}
