import type {
  BodyweightEntry, CardioEntry, CheckIn, DateKey, FoodEntry, ISODate, MeasurementEntry, WorkoutSession,
} from "../types";
import { groupBy } from "./stats";

export type TimelineKind = "workout" | "food" | "weighin" | "measurement" | "photo" | "cardio" | "checkin";

export const TIMELINE_KINDS: { value: TimelineKind; label: string }[] = [
  { value: "workout", label: "Workouts" },
  { value: "food", label: "Food" },
  { value: "weighin", label: "Weigh-ins" },
  { value: "cardio", label: "Cardio" },
  { value: "checkin", label: "Check-ins" },
  { value: "measurement", label: "Measurements" },
  { value: "photo", label: "Photos" },
];

type Live = { deletedAt: string | null };
export type PhotoMeta = { id: string; dateKey: DateKey; pose: string; createdAt: ISODate } & Live;

export type TimelineItem =
  | { kind: "workout"; key: string; dateKey: DateKey; at: ISODate; session: WorkoutSession }
  | { kind: "food"; key: string; dateKey: DateKey; at: ISODate; entries: FoodEntry[] }
  | { kind: "weighin"; key: string; dateKey: DateKey; at: ISODate; entry: BodyweightEntry }
  | { kind: "measurement"; key: string; dateKey: DateKey; at: ISODate; entries: MeasurementEntry[] }
  | { kind: "photo"; key: string; dateKey: DateKey; at: ISODate; photos: PhotoMeta[] }
  | { kind: "cardio"; key: string; dateKey: DateKey; at: ISODate; entry: CardioEntry }
  | { kind: "checkin"; key: string; dateKey: DateKey; at: ISODate; entry: CheckIn };

export interface TimelineInput {
  sessions?: readonly WorkoutSession[];
  foodEntries?: readonly FoodEntry[];
  bodyweights?: readonly BodyweightEntry[];
  measurements?: readonly MeasurementEntry[];
  photos?: readonly PhotoMeta[];
  cardio?: readonly CardioEntry[];
  checkins?: readonly CheckIn[];
}

const latest = (xs: string[]) => xs.reduce((a, b) => (a > b ? a : b));
/** Sort key for records without their own time: when they were created if that was the same day, else the end of the day. */
const untimed = (dateKey: DateKey, createdAt: ISODate) => (createdAt.slice(0, 10) === dateKey ? createdAt : `${dateKey}T23:59:59.999Z`);

/**
 * Chronological feed, newest first: by calendar day, then by time within the day.
 * Food entries, measurements and photos are grouped per day so a day of logging
 * is one item rather than twenty. Scheduled (never started) sessions are left out.
 */
export function buildTimeline(input: TimelineInput, kinds?: ReadonlySet<TimelineKind>): TimelineItem[] {
  const want = (k: TimelineKind) => !kinds || kinds.has(k);
  const items: TimelineItem[] = [];
  const live = <T extends Live>(xs: readonly T[] | undefined) => (xs ?? []).filter((x) => !x.deletedAt);

  if (want("workout")) for (const s of live(input.sessions)) {
    if (s.status === "scheduled") continue;
    items.push({ kind: "workout", key: `w:${s.id}`, dateKey: s.dateKey, at: s.startedAt ?? s.endedAt ?? untimed(s.dateKey, s.createdAt), session: s });
  }
  if (want("food")) for (const [dateKey, entries] of groupBy(live(input.foodEntries), (e) => e.dateKey)) {
    items.push({ kind: "food", key: `f:${dateKey}`, dateKey, at: latest(entries.map((e) => e.loggedAt)), entries });
  }
  if (want("weighin")) for (const e of live(input.bodyweights)) {
    items.push({ kind: "weighin", key: `b:${e.id}`, dateKey: e.dateKey, at: e.measuredAt, entry: e });
  }
  if (want("measurement")) for (const [dateKey, entries] of groupBy(live(input.measurements), (e) => e.dateKey)) {
    items.push({ kind: "measurement", key: `m:${dateKey}`, dateKey, at: latest(entries.map((e) => e.measuredAt)), entries });
  }
  if (want("photo")) for (const [dateKey, photos] of groupBy(live(input.photos), (e) => e.dateKey)) {
    items.push({ kind: "photo", key: `p:${dateKey}`, dateKey, at: latest(photos.map((p) => p.createdAt)), photos });
  }
  if (want("cardio")) for (const e of live(input.cardio)) {
    items.push({ kind: "cardio", key: `c:${e.id}`, dateKey: e.dateKey, at: e.startedAt ?? untimed(e.dateKey, e.createdAt), entry: e });
  }
  if (want("checkin")) for (const e of live(input.checkins)) {
    items.push({ kind: "checkin", key: `k:${e.id}`, dateKey: e.dateKey, at: untimed(e.dateKey, e.createdAt), entry: e });
  }
  return items.sort((a, b) => (a.dateKey !== b.dateKey ? (a.dateKey < b.dateKey ? 1 : -1) : a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** Where each item can be viewed or edited. */
export function timelineHref(item: TimelineItem): string {
  switch (item.kind) {
    case "workout": return "/training/history";
    case "food": return `/food?date=${item.dateKey}`;
    case "weighin": return `/progress?tab=bodyweight&edit=${item.entry.id}`;
    case "measurement": return "/progress?tab=measurements";
    case "photo": return "/progress?tab=measurements#photos";
    case "cardio": return `/progress?tab=cardio&edit=${item.entry.id}`;
    case "checkin": return `/progress?tab=recovery&date=${item.dateKey}`;
  }
}
