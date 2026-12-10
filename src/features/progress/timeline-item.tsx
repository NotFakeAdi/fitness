"use client";
import * as React from "react";
import Link from "next/link";
import { Apple, BedDouble, Camera, ChevronRight, Dumbbell, HeartPulse, Ruler, Scale } from "lucide-react";
import { Badge } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, formatTime } from "@/lib/time";
import type { WorkoutStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import { sumNutrients } from "@/lib/food/totals";
import { timelineHref, type TimelineItem, type TimelineKind } from "@/lib/progress/timeline";
import { CHECKIN_METRICS } from "@/lib/progress/recovery";
import { CARDIO_LABEL } from "./sheets";
import { capitalize, distanceUnitOf, fmtKg, fmtLen, fmtNum, lengthUnitOf } from "./format";
import { cardioDetail } from "./cardio-tab";

export const KIND_ICON: Record<TimelineKind, React.ComponentType<{ className?: string }>> = {
  workout: Dumbbell, food: Apple, weighin: Scale, measurement: Ruler, photo: Camera, cardio: HeartPulse, checkin: BedDouble,
};
export const KIND_COLOR: Record<TimelineKind, string> = {
  workout: "text-peach bg-peach/12",
  food: "text-good bg-good/12",
  weighin: "text-info bg-info/12",
  measurement: "text-[var(--chart-2)] bg-[var(--chart-2)]/12",
  photo: "text-muted bg-white/6",
  cardio: "text-[var(--chart-2)] bg-rose/20",
  checkin: "text-warn bg-warn/12",
};
export const STATUS_LABEL: Record<WorkoutStatus, { label: string; tone: "good" | "bad" | "warn" | "info" | "neutral" }> = {
  completed: { label: "Completed", tone: "good" },
  abandoned: { label: "Abandoned", tone: "bad" },
  interrupted: { label: "Interrupted", tone: "warn" },
  in_progress: { label: "In progress", tone: "info" },
  paused: { label: "Paused", tone: "info" },
  scheduled: { label: "Scheduled", tone: "neutral" },
};

function describe(item: TimelineItem, s: ReturnType<typeof useSettings>): { title: string; detail: string | null; badge?: React.ReactNode; time: string | null } {
  const unit = s?.weightUnit ?? "kg";
  const tz = s?.timezone ?? DEFAULT_TZ;
  switch (item.kind) {
    case "workout": {
      const st = STATUS_LABEL[item.session.status];
      const mins = item.session.activeMs > 0 ? `${fmtNum(item.session.activeMs / 60000, 0)} min active` : null;
      return { title: item.session.name, detail: mins, badge: <Badge tone={st.tone}>{st.label}</Badge>, time: item.session.startedAt ? formatTime(item.session.startedAt, tz) : null };
    }
    case "food": {
      const sum = sumNutrients(item.entries);
      const kcal = sum.totals.calories, p = sum.totals.protein;
      const parts = [kcal !== null ? `${fmtNum(kcal, 0)} kcal` : null, p !== null ? `${fmtNum(p, 0)} g protein` : null].filter(Boolean);
      return { title: `Food · ${item.entries.length} entr${item.entries.length === 1 ? "y" : "ies"}`, detail: parts.length ? parts.join(" · ") + (sum.unknown.calories ? " (partial)" : "") : null, time: null };
    }
    case "weighin":
      return { title: `Weigh-in · ${fmtKg(item.entry.weightKg, unit, 2)}`, detail: item.entry.note || null, time: formatTime(item.entry.measuredAt, tz) };
    case "measurement": {
      const lu = lengthUnitOf(s);
      return { title: `Measurements · ${item.entries.length} site${item.entries.length === 1 ? "" : "s"}`, detail: item.entries.map((e) => `${capitalize(e.site)} ${fmtLen(e.valueCm, lu)}`).join(" · "), time: null };
    }
    case "photo":
      return { title: `Progress photo${item.photos.length === 1 ? "" : "s"} · ${item.photos.length}`, detail: item.photos.map((p) => p.pose).join(", ") + " · on this device only", time: null };
    case "cardio":
      return { title: `${CARDIO_LABEL[item.entry.type]} · ${item.entry.durationMin} min`, detail: cardioDetail(item.entry, distanceUnitOf(s)) || item.entry.notes || null, time: item.entry.startedAt ? formatTime(item.entry.startedAt, tz) : null };
    case "checkin": {
      const c = item.entry;
      const parts = CHECKIN_METRICS.filter((m) => c[m.key] !== null).map((m) => `${m.label} ${fmtNum(c[m.key], 1)}${m.key === "sleepHours" ? " h" : "/5"}`);
      return { title: "Check-in", detail: parts.join(" · ") || c.notes || null, time: null };
    }
  }
}

export function TimelineRow({ item, compact, onClick }: { item: TimelineItem; compact?: boolean; onClick?: () => void }) {
  const s = useSettings();
  const d = describe(item, s);
  const Icon = KIND_ICON[item.kind];
  const body = (
    <>
      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", KIND_COLOR[item.kind])}><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-sm font-semibold text-ink">{d.title}</span>
          {d.badge}
        </span>
        {d.detail && <span className={cn("block text-xs text-muted", compact ? "truncate" : "line-clamp-2")}>{d.detail}</span>}
      </span>
      {d.time && <span className="tnum shrink-0 text-xs text-muted">{d.time}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted/60 transition-transform group-hover:translate-x-0.5" />
    </>
  );
  const cls = "group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/4";
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{body}</button>;
  return <Link href={timelineHref(item)} className={cls}>{body}</Link>;
}
