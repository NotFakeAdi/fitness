"use client";
import * as React from "react";
import { ListTree } from "lucide-react";
import { motion } from "motion/react";
import { Button, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { addDays, formatDateKey } from "@/lib/time";
import { cn } from "@/lib/cn";
import { TIMELINE_KINDS, buildTimeline, type TimelineItem, type TimelineKind } from "@/lib/progress/timeline";
import { useBodyweights, useCardio, useCheckins, useFoodEntries, useMeasurements, usePhotos, useSessions } from "./data";
import { KIND_ICON, TimelineRow } from "./timeline-item";

const PAGE = 40;

export function useTimeline(kinds?: ReadonlySet<TimelineKind>): TimelineItem[] | undefined {
  const sessions = useSessions();
  const foodEntries = useFoodEntries();
  const bodyweights = useBodyweights();
  const measurements = useMeasurements();
  const photos = usePhotos();
  const cardio = useCardio();
  const checkins = useCheckins();
  return React.useMemo(() => {
    if (!sessions || !foodEntries || !bodyweights || !measurements || !photos || !cardio || !checkins) return undefined;
    return buildTimeline({ sessions, foodEntries, bodyweights, measurements, photos, cardio, checkins }, kinds);
  }, [sessions, foodEntries, bodyweights, measurements, photos, cardio, checkins, kinds]);
}

export function dayHeading(k: string, today: string) {
  if (k === today) return "Today";
  if (k === addDays(today, -1)) return "Yesterday";
  return formatDateKey(k, { weekday: "long", day: "numeric", month: "long", year: k.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
}

export function TimelineView() {
  const today = useToday();
  const [selected, setSelected] = React.useState<Set<TimelineKind>>(() => new Set(TIMELINE_KINDS.map((k) => k.value)));
  const [limit, setLimit] = React.useState(PAGE);
  const items = useTimeline(selected);
  const sentinel = React.useRef<HTMLDivElement>(null);
  const hasMore = !!items && items.length > limit;

  React.useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + PAGE); }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore]);

  const toggle = (k: TimelineKind) => {
    setLimit(PAGE);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
  };
  const all = selected.size === TIMELINE_KINDS.length;

  const groups = React.useMemo(() => {
    const out: { dateKey: string; items: TimelineItem[] }[] = [];
    for (const it of (items ?? []).slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.dateKey === it.dateKey) last.items.push(it);
      else out.push({ dateKey: it.dateKey, items: [it] });
    }
    return out;
  }, [items, limit]);

  return (
    <div>
      <PageHeader title="Timeline" subtitle="Everything you logged, newest first. Tap an item to view or edit it." />
      <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by type">
        <button type="button" onClick={() => { setLimit(PAGE); setSelected(all ? new Set() : new Set(TIMELINE_KINDS.map((k) => k.value))); }}
          className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors pointer-coarse:min-h-10", all ? "border-peach bg-peach text-bg" : "border-line text-muted hover:text-ink")}>
          All
        </button>
        {TIMELINE_KINDS.map((k) => {
          const Icon = KIND_ICON[k.value];
          const on = selected.has(k.value);
          return (
            <button key={k.value} type="button" aria-pressed={on} onClick={() => toggle(k.value)}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors pointer-coarse:min-h-10", on ? "border-peach/60 bg-peach/12 text-peach" : "border-line text-muted hover:text-ink")}>
              <Icon className="h-3.5 w-3.5" /> {k.label}
            </button>
          );
        })}
      </div>

      {!items ? (
        <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={<ListTree className="h-8 w-8" />} title={selected.size === 0 ? "No types selected" : "Nothing logged yet"} body={selected.size === 0 ? "Pick at least one type above." : "Workouts, food, weigh-ins, cardio and check-ins will show up here as you log them."} />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.dateKey}>
              <h2 className="sticky top-[calc(max(0.625rem,env(safe-area-inset-top))+2.5625rem)] z-10 -mx-1 mb-1.5 bg-bg/80 px-1 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted backdrop-blur lg:top-0">{dayHeading(g.dateKey, today)}</h2>
              <Card className="p-1.5 sm:p-2">
                {g.items.map((it) => (
                  <motion.div key={it.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                    <TimelineRow item={it} />
                  </motion.div>
                ))}
              </Card>
            </section>
          ))}
          <div ref={sentinel} />
          {hasMore ? (
            <div className="flex justify-center"><Button variant="secondary" onClick={() => setLimit((n) => n + PAGE)}>Load more</Button></div>
          ) : (
            <p className="py-4 text-center text-xs text-muted">That&apos;s everything.</p>
          )}
        </div>
      )}
    </div>
  );
}
