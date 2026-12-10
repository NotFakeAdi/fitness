"use client";
import Link from "next/link";
import { Footprints } from "lucide-react";
import { Badge } from "@/components/ui";
import { isLegDay, nextProgramDay } from "@/lib/progress/cardio";
import { useActiveProgram, useSessions } from "../data";

export function LegDayHint() {
  const program = useActiveProgram();
  const sessions = useSessions();
  const next = program && sessions ? nextProgramDay(program, sessions) : null;
  if (!next) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted">
      <Footprints className="h-3.5 w-3.5" /> Next programme day: <span className="text-ink">{next.name}</span>
      {isLegDay(next) && <Badge tone="info">leg day</Badge>}
      <Link href="/training/program" className="ml-1 inline-flex items-center text-peach hover:underline pointer-coarse:min-h-10">Programme</Link>
    </p>
  );
}
