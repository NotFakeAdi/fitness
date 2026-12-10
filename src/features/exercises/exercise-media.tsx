"use client";
import * as React from "react";
import Image from "next/image";
import { useLiveQuery } from "dexie-react-hooks";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ImageOff, Info, Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import type { Exercise } from "@/lib/types";
import { groupOfMuscle, mediaUrls, monogram, type MuscleGroup } from "@/lib/exercises/catalog";
import { Segmented, Tip } from "@/components/ui";

/**
 * Exercise images come from the public-domain free-exercise-db dataset
 * (github.com/yuhonas/free-exercise-db). Every image has a loading skeleton
 * and a monogram fallback, so a missing or failed image never looks broken.
 */

const GROUP_TINT: Record<MuscleGroup, string> = {
  chest: "from-rose/70 to-plum",
  shoulders: "from-[#7a5a8c] to-plum",
  back: "from-plum to-[#2b1a34]",
  arms: "from-rose/60 to-[#3d2547]",
  legs: "from-[#6b3f62] to-[#2b1a34]",
  core: "from-[#58406a] to-plum",
};

function useExerciseRecord(id: string, given?: Exercise | null) {
  const fetched = useLiveQuery(async () => (given ? null : (await getDb().exercises.get(id)) ?? null), [id, !!given]);
  return given ?? fetched ?? null;
}

/** Monogram tile used when there is no image (or it failed to load). */
export function ExerciseFallback({ name, group, className, large }: { name: string; group: MuscleGroup | null; className?: string; large?: boolean }) {
  return (
    <div
      className={cn(
        "relative grid h-full w-full place-items-center overflow-hidden bg-gradient-to-br",
        GROUP_TINT[group ?? "core"],
        className,
      )}
      aria-hidden
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(246_219_192/0.18),transparent_60%)]" />
      <span className={cn("relative font-bold tracking-tight text-peach/90", large ? "text-5xl" : "text-[clamp(0.7rem,38cqw,1.6rem)]")}>
        {monogram(name)}
      </span>
    </div>
  );
}

type LoadState = "loading" | "loaded" | "error";

function RemoteImage({ src, alt, sizes, fit = "cover", onState, priority }: {
  src: string; alt: string; sizes: string; fit?: "cover" | "contain"; onState?: (s: LoadState) => void; priority?: boolean;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      loading={priority ? undefined : "lazy"}
      className={cn(fit === "cover" ? "object-cover" : "object-contain")}
      onLoad={() => onState?.("loaded")}
      onError={() => onState?.("error")}
    />
  );
}

/** Rounded thumbnail. Pass `exercise` when you already have it to skip a lookup; `fill` stretches to the parent. */
export function ExerciseThumb({ exerciseId, size = 56, className, exercise, fill }: {
  exerciseId: string; size?: number; className?: string; exercise?: Exercise | null; fill?: boolean;
}) {
  const ex = useExerciseRecord(exerciseId, exercise);
  const urls = mediaUrls(ex?.mediaId);
  const [state, setState] = React.useState<{ src: string | null; s: LoadState }>({ src: null, s: "loading" });
  const src = urls?.start ?? null;
  const current: LoadState = state.src === src ? state.s : "loading";
  const group = ex?.primaryMuscles[0] ? groupOfMuscle(ex.primaryMuscles[0]) : null;

  return (
    <div
      className={cn("relative shrink-0 overflow-hidden rounded-xl border border-line/60 bg-ivory [container-type:inline-size]", fill && "h-full w-full", className)}
      style={fill ? undefined : { width: size, height: size }}
    >
      {!ex || !src || current === "error" ? (
        ex ? <ExerciseFallback name={ex.name} group={group} /> : <div className="skeleton h-full w-full" />
      ) : (
        <>
          {current === "loading" && <div className="skeleton absolute inset-0" />}
          <RemoteImage
            src={src}
            alt=""
            sizes={fill ? "(min-width: 640px) 320px, 96px" : `${Math.round(size * 2)}px`}
            onState={(s) => setState({ src, s })}
          />
        </>
      )}
    </div>
  );
}

function Frame({ src, alt, label, active = true, onState, state, priority }: {
  src: string; alt: string; label?: string; active?: boolean; onState: (s: LoadState) => void; state: LoadState; priority?: boolean;
}) {
  return (
    <div className={cn("absolute inset-0 transition-opacity duration-700 ease-in-out", active ? "opacity-100" : "opacity-0")}>
      <RemoteImage src={src} alt={alt} sizes="(min-width: 1024px) 560px, 100vw" fit="contain" onState={onState} priority={priority} />
      {state === "loading" && <div className="skeleton absolute inset-0 rounded-none" />}
      {label && state !== "error" && (
        <span className="absolute left-3 top-3 rounded-full bg-bg/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-peach backdrop-blur">
          {label}
        </span>
      )}
    </div>
  );
}

function FrameError({ name, group }: { name: string; group: MuscleGroup | null }) {
  return (
    <div className="absolute inset-0">
      <ExerciseFallback name={name} group={group} large />
      <span className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5 text-xs text-peach/80">
        <ImageOff className="h-3.5 w-3.5" /> Image unavailable
      </span>
    </div>
  );
}

/** Detail-page media: an alternating "movement" view and a start/finish pair. */
export function ExerciseMedia({ exercise }: { exercise: Exercise }) {
  const urls = mediaUrls(exercise.mediaId);
  const reduce = useReducedMotionConfig() ?? false;
  const [view, setView] = React.useState<"movement" | "frames">("movement");
  const [userPlaying, setUserPlaying] = React.useState<boolean | null>(null);
  const playing = userPlaying ?? !reduce;
  const [frame, setFrame] = React.useState<0 | 1>(0);
  const [states, setStates] = React.useState<Record<string, LoadState>>({});
  const group = exercise.primaryMuscles[0] ? groupOfMuscle(exercise.primaryMuscles[0]) : null;

  const st = (src: string): LoadState => states[src] ?? "loading";
  const set = (src: string) => (s: LoadState) => setStates((p) => (p[src] === s ? p : { ...p, [src]: s }));
  const bothLoaded = !!urls && st(urls.start) === "loaded" && st(urls.finish) === "loaded";

  React.useEffect(() => {
    if (!playing || view !== "movement" || !bothLoaded) return;
    const t = window.setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), 1600);
    return () => window.clearInterval(t);
  }, [playing, view, bothLoaded]);

  if (!urls) {
    return (
      <div className="overflow-hidden rounded-2xl border border-line/70">
        <div className="relative aspect-[4/3] w-full">
          <ExerciseFallback name={exercise.name} group={group} large />
        </div>
        <p className="flex items-center gap-2 border-t border-line/70 bg-bg/40 px-4 py-3 text-sm text-muted">
          <ImageOff className="h-4 w-4 shrink-0" /> No reference image for this exercise. The cues below describe the movement.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[{ value: "movement", label: "Movement" }, { value: "frames", label: "Start & finish" }]}
        />
        {view === "movement" && (
          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg border border-line bg-bg/60 p-0.5 text-xs font-semibold">
              {(["Start", "Finish"] as const).map((l, i) => (
                <button
                  key={l}
                  onClick={() => { setUserPlaying(false); setFrame(i as 0 | 1); }}
                  className={cn("rounded-md px-2 py-1 transition-colors", frame === i ? "bg-elevated text-ink" : "text-muted hover:text-ink")}
                  aria-pressed={frame === i}
                >
                  {l}
                </button>
              ))}
            </div>
            <Tip content={playing ? "Pause" : "Play movement"}>
              <button
                onClick={() => setUserPlaying(!playing)}
                className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-bg/60 text-ink transition-colors hover:border-muted hover:bg-white/5"
                aria-label={playing ? "Pause movement" : "Play movement"}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
            </Tip>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {view === "movement" ? (
          <motion.div key="movement" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line/70 bg-ivory">
              {st(urls.start) === "error" || st(urls.finish) === "error" ? (
                <FrameError name={exercise.name} group={group} />
              ) : (
                <>
                  <Frame src={urls.start} alt={`${exercise.name}: start position`} label="Start" active={frame === 0} state={st(urls.start)} onState={set(urls.start)} priority />
                  <Frame src={urls.finish} alt={`${exercise.name}: finish position`} label="Finish" active={frame === 1} state={st(urls.finish)} onState={set(urls.finish)} />
                </>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div key="frames" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="grid grid-cols-2 gap-2 sm:gap-3">
            {([["Start", urls.start], ["Finish", urls.finish]] as const).map(([label, src]) => (
              <figure key={label} className="min-w-0">
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line/70 bg-ivory sm:aspect-[4/5]">
                  {st(src) === "error" ? (
                    <FrameError name={exercise.name} group={group} />
                  ) : (
                    <Frame src={src} alt={`${exercise.name}: ${label.toLowerCase()} position`} state={st(src)} onState={set(src)} />
                  )}
                </div>
                <figcaption className="mt-1.5 text-center text-xs font-semibold uppercase tracking-[0.1em] text-muted">{label}</figcaption>
              </figure>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {exercise.mediaNote && (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
          {exercise.mediaNote}
        </p>
      )}
      <p className="text-[11px] text-muted/70">
        Images:{" "}
        <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-ink">
          free-exercise-db
        </a>
        , public domain
      </p>
    </div>
  );
}
