"use client";
import * as React from "react";
import { cn } from "@/lib/cn";
import type { Muscle } from "@/lib/types";

/**
 * Abstract front/back body map. Primary muscles glow peach, secondary rose.
 * Every region is drawn for the left half (viewer's left) and mirrored, so
 * the figure is always symmetrical and nothing can drift out of the silhouette.
 */

type Region = { muscle: Muscle; d: string };

// ---- silhouette (left half; mirrored for the right)
const BODY_HALF = [
  // torso
  "M60,37 C54,38 46,41 38,43 C33,45 30,49 30,55 C31,61 34,64 36,66 C38,80 40,96 42,110 C41,120 38,128 38,138 L60,140 Z",
  // arm
  "M33,46 C27,47 23,54 23,62 C22,74 23,86 24,97 C22,108 21,122 22,137 L28,138 C29,125 31,110 32,99 C35,86 37,74 37,62 Z",
  // leg
  "M38,134 C36,158 39,178 41,193 C40,210 42,230 44,245 L55,245 C56,230 57,210 56,194 C58,176 60,156 60,140 Z",
];
const HAND = "M21,137 C19,142 20,149 24,151 C28,150 29,143 28,138 Z";
const FOOT = "M43,244 C40,248 42,252 48,252 L56,252 C57,249 56,246 55,244 Z";

// ---- muscle regions, left half
const FRONT: Region[] = [
  { muscle: "traps", d: "M53,38 C50,41 45,43 41,44 L52,46 L57,41 Z" },
  { muscle: "front delts", d: "M41,45 C35,46 31,50 31,56 C33,61 37,62 40,59 C42,54 43,49 41,45 Z" },
  { muscle: "side delts", d: "M31,49 C27,51 25,55 25,60 C27,62 29,61 31,58 C30,55 30,52 31,49 Z" },
  { muscle: "chest", d: "M58,47 C52,45 46,46 42,50 C40,56 41,63 45,67 C50,70 55,70 58,68 Z" },
  { muscle: "biceps", d: "M26,64 C24,70 24,79 26,86 C28,89 32,88 33,84 C35,77 35,70 34,64 C32,61 28,61 26,64 Z" },
  { muscle: "forearms", d: "M25,99 C23,108 22,120 23,132 L27,133 C28,122 30,110 31,100 C29,97 26,97 25,99 Z" },
  { muscle: "abs", d: "M58.5,72 L53,72 C52,84 52,100 53,116 C55,120 57,121 58.5,121 Z" },
  { muscle: "obliques", d: "M51,74 L45,72 C43,82 43,98 45,112 C47,116 49,117 51,116 C50,102 50,88 51,74 Z" },
  { muscle: "abductors", d: "M40,124 C38,128 38,136 39,142 L42,141 C42,135 42,129 40,124 Z" },
  { muscle: "quads", d: "M42,142 C40,156 41,172 44,186 C47,190 52,190 54,186 C56,172 56,156 54,144 C50,140 45,139 42,142 Z" },
  { muscle: "adductors", d: "M58.5,142 C56,146 55,156 55.5,170 C57,166 58.5,156 58.5,150 Z" },
  { muscle: "calves", d: "M43,200 C42,210 43,222 45,232 L48,232 C49,222 49,210 47,200 C46,198 44,198 43,200 Z" },
];

const BACK: Region[] = [
  { muscle: "traps", d: "M60,38 C55,40 48,43 42,45 C47,48 52,52 55,58 C57,64 59,70 60,74 Z" },
  { muscle: "rear delts", d: "M41,46 C35,46 31,50 31,56 C33,61 37,61 40,58 C42,55 43,50 41,46 Z" },
  { muscle: "side delts", d: "M31,49 C27,51 25,55 25,60 C27,62 29,61 31,58 C30,55 30,52 31,49 Z" },
  { muscle: "upper back", d: "M53,58 C50,54 45,52 41,53 C40,58 42,63 46,66 C50,68 54,70 57,72 Z" },
  { muscle: "lats", d: "M40,64 C38,72 39,84 42,96 C45,102 50,104 54,102 C56,94 57,84 57,76 C52,72 45,68 40,64 Z" },
  { muscle: "lower back", d: "M58.5,98 L54,100 C53,108 53,116 54,122 L58.5,123 Z" },
  { muscle: "triceps", d: "M26,64 C24,70 24,79 26,86 C28,89 32,88 33,84 C35,77 35,70 34,64 C32,61 28,61 26,64 Z" },
  { muscle: "forearms", d: "M25,99 C23,108 22,120 23,132 L27,133 C28,122 30,110 31,100 C29,97 26,97 25,99 Z" },
  { muscle: "abductors", d: "M42,118 C39,121 38,126 39,131 C42,130 44,126 45,121 Z" },
  { muscle: "glutes", d: "M58.5,124 C53,121 46,122 42,128 C39,134 40,142 45,146 C50,149 55,148 58.5,146 Z" },
  { muscle: "hamstrings", d: "M42,150 C40,162 41,176 44,188 C47,191 52,191 54,188 C55,176 55,162 54,151 C50,149 45,148 42,150 Z" },
  { muscle: "adductors", d: "M58.5,150 C56.5,154 55.5,162 56,172 C57.5,168 58.5,160 58.5,154 Z" },
  { muscle: "calves", d: "M42,198 C40,207 41,219 45,228 C48,230 52,229 54,226 C56,217 56,206 54,198 C50,195 45,195 42,198 Z" },
];

const MIRROR = "translate(120,0) scale(-1,1)";

export function MuscleFigure({ primary, secondary, back, ...props }: {
  primary: Set<Muscle>; secondary: Set<Muscle>; back?: boolean;
} & React.SVGProps<SVGSVGElement>) {
  const regions = back ? BACK : FRONT;
  const gradientId = "mm-" + React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fillFor = (m: Muscle) => (primary.has(m) ? "var(--peach)" : secondary.has(m) ? "var(--rose)" : "rgba(255,255,255,0.055)");
  const opacityFor = (m: Muscle) => (primary.has(m) ? 0.95 : secondary.has(m) ? 0.9 : 1);
  const half = (key: string) => (
    <g key={key}>
      {BODY_HALF.map((d, i) => (
        <path key={i} d={d} fill="var(--elevated)" />
      ))}
      <path d={HAND} fill="var(--elevated)" />
      <path d={FOOT} fill="var(--elevated)" />
      {regions.map((r, i) => (
        <path
          key={i}
          d={r.d}
          fill={fillFor(r.muscle)}
          fillOpacity={opacityFor(r.muscle)}
          stroke="var(--bg)"
          strokeOpacity={0.35}
          strokeWidth={0.6}
          className="transition-[fill] duration-300"
        >
          <title>{r.muscle}</title>
        </path>
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 120 258" role="img" aria-label={back ? "Back view" : "Front view"} {...props}>
        <defs>
          <radialGradient id={gradientId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="var(--plum)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--plum)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="60" cy="120" rx="58" ry="118" fill={`url(#${gradientId})`} />
        {/* head + neck */}
        <rect x="54" y="26" width="12" height="14" rx="4" fill="var(--elevated)" />
        <ellipse cx="60" cy="16" rx="10.5" ry="12.5" fill="var(--elevated)" />
        {half("l")}
        <g transform={MIRROR}>{half("r")}</g>
        {back && <path d="M60,76 L60,124" stroke="var(--bg)" strokeOpacity="0.4" strokeWidth="0.8" />}
      </svg>
  );
}

function Figure({ primary, secondary, label, back }: {primary: Set<Muscle>; secondary: Set<Muscle>; label: string; back?: boolean}) {
  return (
    <figure className="flex min-w-0 flex-1 flex-col items-center">
      <MuscleFigure primary={primary} secondary={secondary} back={back} className="h-auto w-full max-w-[150px]" />
      <figcaption className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</figcaption>
    </figure>
  );
}

export function MuscleMap({ primary, secondary, className, legend = true }: {
  primary: Muscle[]; secondary: Muscle[]; className?: string; legend?: boolean;
}) {
  const p = React.useMemo(() => new Set(primary), [primary]);
  const s = React.useMemo(() => new Set(secondary.filter((m) => !primary.includes(m))), [primary, secondary]);
  return (
    <div className={cn("w-full", className)}>
      <div className="mx-auto flex max-w-sm items-start justify-center gap-4">
        <Figure primary={p} secondary={s} label="Front" />
        <Figure primary={p} secondary={s} label="Back" back />
      </div>
      {legend && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-peach" />Primary</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose" />Secondary</span>
        </div>
      )}
    </div>
  );
}
