"use client";
import { Badge } from "@/components/ui";
import type { WorkoutSession } from "@/lib/types";

const MAP: Record<WorkoutSession["status"], { label: string; tone: "good" | "warn" | "bad" | "neutral" | "accent" | "info" }> = {
  scheduled: { label: "Scheduled", tone: "neutral" },
  in_progress: { label: "In progress", tone: "accent" },
  paused: { label: "Paused", tone: "warn" },
  interrupted: { label: "Interrupted", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  abandoned: { label: "Abandoned", tone: "neutral" },
};

export function StatusBadge({ session, rest }: { session: Pick<WorkoutSession, "status" | "stoppedForSafety">; rest?: boolean }) {
  if (session.stoppedForSafety) return <Badge tone="bad">Stopped for safety</Badge>;
  if (rest && session.status === "completed") return <Badge tone="info">Rest day</Badge>;
  const m = MAP[session.status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export const STATUS_OPTIONS = Object.entries(MAP).map(([value, v]) => ({ value: value as WorkoutSession["status"], label: v.label }));
