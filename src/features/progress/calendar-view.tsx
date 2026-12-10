"use client";
import * as React from "react";
import { ChevronLeft, ChevronRight, HeartPulse, BedDouble, Scale } from "lucide-react";
import { Button, Card, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { formatDateKey, monthStart } from "@/lib/time";
import type { BodyweightEntry, CardioEntry, WorkoutStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import { addMonths, monthRange } from "@/lib/progress/range";
import { aggregateDays, dayWorkoutStatus, monthGrid, type DayAgg } from "@/lib/progress/calendar";
import { buildTimeline, type TimelineItem } from "@/lib/progress/timeline";
import { useBodyweights, useCardio, useCheckins, useFoodEntries, useMeasurements, usePhotos, useSessions } from "./data";
import { TimelineRow } from "./timeline-item";
import { CardioSheet, CheckInSheet, WeighInSheet } from "./sheets";

const WORKOUT_DOT: Record<WorkoutStatus, string> = {
  completed: "bg-good", abandoned: "bg-bad", interrupted: "bg-warn", in_progress: "bg-info", paused: "bg-info", scheduled: "bg-muted",
};
const MARKERS = [
  { key: "food", label: "Food logged", cls: "bg-[var(--chart-4)]/70" },
  { key: "weighin", label: "Weigh-in", cls: "bg-info" },
  { key: "cardio", label: "Cardio", cls: "bg-[var(--chart-2)]" },
  { key: "checkin", label: "Check-in", cls: "bg-peach" },
] as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dots(d: DayAgg | undefined) {
  if (!d) return [];
  const out: { cls: string; label: string }[] = [];
  const st = dayWorkoutStatus(d);
  if (st) out.push({ cls: WORKOUT_DOT[st], label: `Workout ${st.replace("_", " ")}` });
  if (d.foodEntries) out.push({ cls: MARKERS[0].cls, label: `${d.foodEntries} food entries` });
  if (d.weighIns) out.push({ cls: MARKERS[1].cls, label: "Weigh-in" });
  if (d.cardioSessions) out.push({ cls: MARKERS[2].cls, label: `${d.cardioMin} min cardio` });
  if (d.checkIn) out.push({ cls: MARKERS[3].cls, label: "Check-in" });
  return out;
}

export function CalendarView() {
  const today = useToday();
  const [month, setMonth] = React.useState<string | null>(null);
  const [day, setDay] = React.useState<string | null>(null);
  const m = month ?? monthStart(today);
  const range = monthRange(m);

  const sessions = useSessions();
  const foodEntries = useFoodEntries(range);
  const bodyweights = useBodyweights();
  const cardio = useCardio();
  const checkins = useCheckins();
  const measurements = useMeasurements();
  const photos = usePhotos();
  const ready = sessions && foodEntries && bodyweights && cardio && checkins && measurements && photos;

  const days = React.useMemo(
    () => (ready ? aggregateDays({ sessions: sessions!, foodEntries: foodEntries!, bodyweights: bodyweights!, cardio: cardio!, checkins: checkins!, measurements, photos }, range) : new Map<string, DayAgg>()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, sessions, foodEntries, bodyweights, cardio, checkins, measurements, photos, range.start, range.end],
  );
  // Monday-first weeks; days outside the month render as blanks.
  const grid = React.useMemo(() => monthGrid(m).flat().map((k) => (k.slice(0, 7) === m.slice(0, 7) ? k : null)), [m]);

  const active = [...days.values()].filter((d) => d.workouts.length || d.foodEntries || d.weighIns || d.cardioSessions || d.checkIn);
  const completedDays = active.filter((d) => d.workouts.some((w) => w.status === "completed")).length;

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle={formatDateKey(m, { month: "long", year: "numeric" })}
        actions={
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(m, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="outline" size="sm" onClick={() => setMonth(null)} disabled={m === monthStart(today)}>Today</Button>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(m, 1))}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_16rem]">
        <Card className="p-2 sm:p-4">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
            {WEEKDAYS.map((w) => <div key={w} className="py-1.5"><span className="sm:hidden">{w[0]}</span><span className="hidden sm:inline">{w}</span></div>)}
          </div>
          {!ready ? <Skeleton className="h-80" /> : (
            <div className="grid grid-cols-7 gap-1">
              {grid.map((k, i) => {
                if (!k) return <div key={`e${i}`} className="aspect-square sm:aspect-[4/3]" />;
                const d = days.get(k);
                const ds = dots(d);
                const isToday = k === today;
                const future = k > today;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDay(k)}
                    aria-label={`${formatDateKey(k, { weekday: "long", day: "numeric", month: "long" })}${ds.length ? `: ${ds.map((x) => x.label).join(", ")}` : ": nothing logged"}`}
                    className={cn(
                      "flex aspect-square min-w-0 flex-col items-center justify-between rounded-xl border p-1 transition-colors sm:aspect-[4/3] sm:items-start sm:p-2",
                      isToday ? "border-peach/70 bg-peach/8" : "border-line/40 hover:border-muted/60 hover:bg-white/4",
                      future && "opacity-45",
                    )}
                  >
                    <span className={cn("tnum text-xs font-semibold sm:text-sm", isToday ? "text-peach" : "text-ink")}>{Number(k.slice(8))}</span>
                    <span className="flex max-w-full flex-wrap justify-center gap-0.5 sm:justify-start sm:gap-1">
                      {ds.map((x, j) => <span key={j} className={cn("h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2", x.cls)} />)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Legend</p>
            <ul className="space-y-1.5 text-sm">
              <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-good" /> Workout completed</li>
              <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-warn" /> Workout interrupted</li>
              <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-bad" /> Workout abandoned</li>
              <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-info" /> Workout in progress</li>
              {MARKERS.map((mk) => <li key={mk.key} className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", mk.cls)} /> {mk.label}</li>)}
            </ul>
          </Card>
          <Card>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">This month</p>
            <ul className="space-y-1 text-sm">
              <li className="flex justify-between"><span className="text-muted">Lifting days</span><span className="tnum text-ink">{completedDays}</span></li>
              <li className="flex justify-between"><span className="text-muted">Days with food logged</span><span className="tnum text-ink">{active.filter((d) => d.foodEntries).length}</span></li>
              <li className="flex justify-between"><span className="text-muted">Weigh-in days</span><span className="tnum text-ink">{active.filter((d) => d.weighIns).length}</span></li>
              <li className="flex justify-between"><span className="text-muted">Cardio minutes</span><span className="tnum text-ink">{active.reduce((s, d) => s + d.cardioMin, 0)}</span></li>
              <li className="flex justify-between"><span className="text-muted">Check-ins</span><span className="tnum text-ink">{active.filter((d) => d.checkIn).length}</span></li>
            </ul>
          </Card>
        </div>
      </div>
      <DayDrawer date={day} onClose={() => setDay(null)} />
    </div>
  );
}

export function DayDrawer({ date, onClose }: { date: string | null; onClose: () => void }) {
  const today = useToday();
  const sessions = useSessions();
  const food = useFoodEntries(date ? { start: date, end: date } : null);
  const bodyweights = useBodyweights();
  const cardio = useCardio();
  const checkins = useCheckins();
  const measurements = useMeasurements();
  const photos = usePhotos();
  const [weigh, setWeigh] = React.useState<{ open: boolean; entry: BodyweightEntry | null }>({ open: false, entry: null });
  const [cardioSheet, setCardioSheet] = React.useState<{ open: boolean; entry: CardioEntry | null }>({ open: false, entry: null });
  const [checkIn, setCheckIn] = React.useState(false);
  const [lastDate, setLastDate] = React.useState<string | null>(date);
  if (date && date !== lastDate) setLastDate(date);
  const d = date ?? lastDate;

  const items: TimelineItem[] = React.useMemo(() => {
    if (!d) return [];
    const on = <T extends { dateKey: string }>(xs: T[] | undefined) => (xs ?? []).filter((x) => x.dateKey === d);
    return buildTimeline({ sessions: on(sessions), foodEntries: food ?? [], bodyweights: on(bodyweights), cardio: on(cardio), checkins: on(checkins), measurements: on(measurements), photos: on(photos) });
  }, [d, sessions, food, bodyweights, cardio, checkins, measurements, photos]);

  const onItem = (it: TimelineItem) => {
    if (it.kind === "weighin") return () => setWeigh({ open: true, entry: it.entry });
    if (it.kind === "cardio") return () => setCardioSheet({ open: true, entry: it.entry });
    if (it.kind === "checkin") return () => setCheckIn(true);
    return undefined;
  };
  const future = !!d && d > today;
  const hasCheckIn = items.some((i) => i.kind === "checkin");

  return (
    <>
      <Sheet open={!!date} onOpenChange={(v) => !v && onClose()} title={d ? formatDateKey(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "Day"} description={items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : "Nothing logged"}>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{future ? "This day hasn't happened yet." : "Nothing logged on this day."}</p>
        ) : (
          <div className="-mx-2">{items.map((it) => <TimelineRow key={it.key} item={it} onClick={onItem(it)} />)}</div>
        )}
        {!future && d && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Add for this day</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setWeigh({ open: true, entry: null })}><Scale className="h-4 w-4" /> Weigh-in</Button>
              <Button variant="secondary" size="sm" onClick={() => setCardioSheet({ open: true, entry: null })}><HeartPulse className="h-4 w-4" /> Cardio</Button>
              <Button variant="secondary" size="sm" onClick={() => setCheckIn(true)}><BedDouble className="h-4 w-4" /> {hasCheckIn ? "Edit check-in" : "Check-in"}</Button>
            </div>
          </div>
        )}
      </Sheet>
      <WeighInSheet open={weigh.open} onOpenChange={(v) => setWeigh((p) => ({ ...p, open: v }))} entry={weigh.entry} defaultDate={d ?? undefined} />
      <CardioSheet open={cardioSheet.open} onOpenChange={(v) => setCardioSheet((p) => ({ ...p, open: v }))} entry={cardioSheet.entry} defaultDate={d ?? undefined} />
      <CheckInSheet open={checkIn} onOpenChange={setCheckIn} date={d ?? undefined} />
    </>
  );
}
