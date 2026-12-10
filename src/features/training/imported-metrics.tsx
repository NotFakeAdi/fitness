"use client";
/**
 * Display of data that arrives with imports (Hevy CSV, Apple Health / Bevel /
 * Apple Watch): source chip, heart-rate stats, Effort score, HR zones and the
 * per-set extras (RPE, timed / distance sets, source set type).
 * Every piece renders nothing when its data is missing, so native sessions are unchanged.
 */
import type { ReactNode } from "react";
import { Download, Flame, HeartPulse, Info } from "lucide-react";
import { Badge, Card, CardTitle, Tip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNum } from "@/lib/units";
import type { CardioEntry, ImportSource, SessionMetrics, SetMetrics, WorkoutSession } from "@/lib/types";

const SOURCE_LABEL: Record<ImportSource, string> = { hevy: "Hevy", apple_health: "Apple Health" };

/** "Hevy", "Bevel", "Apple Watch"… or null for native records. */
export function sourceName(m: SessionMetrics | null | undefined): string | null {
  if (!m) return null;
  if (m.sourceApp?.trim()) return m.sourceApp.trim();
  return m.source ? SOURCE_LABEL[m.source] : null;
}

export function SourceChip({ metrics, className }: { metrics: SessionMetrics | null | undefined; className?: string }) {
  const name = sourceName(metrics);
  if (!name) return null;
  const via = metrics?.source === "apple_health" && name !== "Apple Health" ? " via Apple Health" : "";
  return (
    <Badge tone="info" className={className}>
      <Download className="h-3 w-3" aria-hidden />
      Imported from {name}{via}
    </Badge>
  );
}

/** Session length: tracked active time, else the wall-clock span (imports). */
export function sessionDurationMs(s: Pick<WorkoutSession, "activeMs" | "startedAt" | "endedAt">): number {
  if (s.activeMs > 0) return s.activeMs;
  if (s.startedAt && s.endedAt) return Math.max(0, Date.parse(s.endedAt) - Date.parse(s.startedAt));
  return 0;
}

const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function hasBodyMetrics(m: SessionMetrics | null | undefined): boolean {
  if (!m) return false;
  return [m.avgHr, m.maxHr, m.activeKcal, m.totalKcal, m.effort, m.distanceKm].some(num) || (m.hrZonesSec?.some((x) => x > 0) ?? false);
}

/** Short summary for list rows: "avg 132 bpm · 410 kcal". */
export function metricsSummary(m: SessionMetrics | null | undefined): string {
  if (!m) return "";
  const parts: string[] = [];
  if (num(m.avgHr)) parts.push(`avg ${Math.round(m.avgHr)} bpm`);
  const kcal = num(m.activeKcal) ? m.activeKcal : m.totalKcal;
  if (num(kcal)) parts.push(`${Math.round(kcal)} kcal`);
  return parts.join(" · ");
}

// ------------------------------------------------------------------ session metrics card

const ZONE_COLORS = ["bg-muted/50", "bg-info", "bg-good", "bg-warn", "bg-bad"];
const ZONE_NAMES = ["Very light", "Light", "Moderate", "Hard", "Maximum"];

function fmtMin(sec: number) {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export function HrZoneBar({ zones }: { zones: number[] }) {
  const z = zones.slice(0, 5).map((x) => (num(x) && x > 0 ? x : 0));
  const total = z.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  return (
    <div>
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-bg/70" role="img" aria-label={z.map((s, i) => `Zone ${i + 1}: ${fmtMin(s)}`).join(", ")}>
        {z.map((s, i) =>
          s > 0 ? <div key={i} className={cn("h-full first:rounded-l-full last:rounded-r-full", ZONE_COLORS[i])} style={{ width: `${(s / total) * 100}%` }} /> : null,
        )}
      </div>
      <ul className="mt-2.5 grid grid-cols-5 gap-1 text-[11px]">
        {z.map((s, i) => (
          <li key={i} className="min-w-0" title={ZONE_NAMES[i]}>
            <div className="flex items-center gap-1 font-semibold text-ink">
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", ZONE_COLORS[i])} />Z{i + 1}
            </div>
            <div className="tnum truncate text-muted">{s > 0 ? `${Math.round((s / total) * 100)}%` : "–"}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Metric({ label, value, unit, sub }: { label: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 truncate text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="tnum text-xl font-bold tracking-tight text-ink">{value}</span>
        {unit && <span className="text-xs text-muted">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

/** Heart rate, calories, Effort and zones. Renders nothing when there is no such data. */
export function SessionMetricsCard({ metrics }: { metrics: SessionMetrics | null | undefined }) {
  if (!metrics || !hasBodyMetrics(metrics)) return null;
  const m = metrics;
  const kcal = num(m.activeKcal) ? m.activeKcal : num(m.totalKcal) ? m.totalKcal : null;
  const effortPct = num(m.effort) ? Math.max(0, Math.min(1, m.effort / 21)) : 0;
  const zones = m.hrZonesSec?.some((x) => x > 0) ? m.hrZonesSec : null;

  return (
    <Card>
      <CardTitle action={<HeartPulse className="h-4 w-4 text-bad" aria-hidden />}>Heart rate & effort</CardTitle>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {num(m.avgHr) && <Metric label="Avg HR" value={Math.round(m.avgHr)} unit="bpm" sub={num(m.minHr) ? `min ${Math.round(m.minHr)}` : undefined} />}
        {num(m.maxHr) && <Metric label="Max HR" value={Math.round(m.maxHr)} unit="bpm" />}
        {kcal !== null && (
          <Metric
            label={<><Flame className="h-3 w-3" aria-hidden /> Calories</>}
            value={Math.round(kcal)}
            unit="kcal"
            sub={num(m.activeKcal) && num(m.totalKcal) ? `${Math.round(m.totalKcal)} total` : num(m.activeKcal) ? "active" : "total"}
          />
        )}
        {num(m.distanceKm) && m.distanceKm > 0 && <Metric label="Distance" value={fmtNum(m.distanceKm, 2)} unit="km" />}
        {num(m.effort) && (
          <div className="min-w-0">
            <Tip content="Dusk's heart-rate score, from 0 (rest) to 21 (all-out). Based on time spent at higher heart rates.">
              <button type="button" className="flex items-center gap-1 text-xs font-medium text-muted hover:text-ink">
                Effort <Info className="h-3 w-3" aria-hidden />
              </button>
            </Tip>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="tnum text-xl font-bold tracking-tight text-ink">{fmtNum(m.effort, 1)}</span>
              <span className="text-xs text-muted">/ 21</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-bg/70">
              <div className="h-full rounded-full bg-peach" style={{ width: `${effortPct * 100}%` }} />
            </div>
            <div className="mt-1 text-[11px] text-muted">Dusk&apos;s heart-rate score</div>
          </div>
        )}
      </div>
      {zones && (
        <div className="mt-4 border-t border-line/50 pt-4">
          <p className="mb-2 text-xs font-medium text-muted">Time in heart-rate zones</p>
          <HrZoneBar zones={zones} />
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ sets

/** "1:00", "12:30", "1:02:03" from seconds. */
export function fmtSetDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

const TYPE_LABEL: Record<string, { label: string; tone: "warn" | "bad" | "info" | "neutral" }> = {
  dropset: { label: "Drop set", tone: "info" },
  drop: { label: "Drop set", tone: "info" },
  failure: { label: "To failure", tone: "bad" },
};

/** Source set types worth flagging (normal / warm-up are already shown by Dusk's own set kind). */
export function sourceTypeBadge(t: string | undefined) {
  if (!t) return null;
  const key = t.trim().toLowerCase();
  if (!key || key === "normal" || key === "warmup" || key === "warm_up" || key === "working") return null;
  const m = TYPE_LABEL[key] ?? { label: key.replace(/[_-]+/g, " "), tone: "neutral" as const };
  return <Badge tone={m.tone} className="capitalize">{m.label}</Badge>;
}

/** Small line under a set with RPE / distance / source set type. Duration is shown in the reps cell. */
export function SetExtras({ metrics, showDuration }: { metrics: SetMetrics | null | undefined; showDuration: boolean }) {
  if (!metrics) return null;
  const parts: string[] = [];
  if (num(metrics.rpe)) parts.push(`RPE ${fmtNum(metrics.rpe, 1)}`);
  if (showDuration && num(metrics.durationSec) && metrics.durationSec > 0) parts.push(fmtSetDuration(metrics.durationSec));
  if (num(metrics.distanceKm) && metrics.distanceKm > 0) parts.push(`${fmtNum(metrics.distanceKm, 2)} km`);
  const badge = sourceTypeBadge(metrics.sourceType);
  if (!parts.length && !badge) return null;
  return (
    <div className="tnum flex flex-wrap items-center gap-1.5 pl-[3.5rem] text-xs text-muted">
      {parts.length > 0 && <span>{parts.join(" · ")}</span>}
      {badge}
    </div>
  );
}

// ------------------------------------------------------------------ cardio

/** Extra cardio detail from imports: "max 171 bpm · 240 kcal · Effort 9.2 · Bevel". */
export function cardioMetricsDetail(c: Pick<CardioEntry, "avgHr" | "metrics">): string[] {
  const m = c.metrics;
  if (!m) return [];
  const parts: string[] = [];
  if (c.avgHr === null && num(m.avgHr)) parts.push(`${Math.round(m.avgHr)} bpm`);
  if (num(m.maxHr)) parts.push(`max ${Math.round(m.maxHr)} bpm`);
  const kcal = num(m.activeKcal) ? m.activeKcal : m.totalKcal;
  if (num(kcal)) parts.push(`${Math.round(kcal)} kcal`);
  if (num(m.effort)) parts.push(`Effort ${fmtNum(m.effort, 1)}`);
  const src = sourceName(m);
  if (src) parts.push(src);
  return parts;
}
