import { describe, expect, it } from "vitest";
import { normalizeUsername, RESERVED_USERNAMES, validateDisplayName, validateUsername } from "./username";
import { DEFAULT_SCOPES, hasAnyScope, scopeSummary, scopesFromRow, seesHistory, seesLive, toggleScope } from "./scopes";
import {
  buildBodyweight, buildLive, buildNutrition, buildOverview, buildPrs, buildRecent, buildWeeks, exerciseInfo,
  liveActiveMs, LIVE_STALE_MS, pickLiveSession,
} from "./overview";
import { toSocialError } from "./api";
import type { SharedExerciseRow, SharedSessionExerciseRow, SharedSessionRow, SharedSetRow, ShareScopes } from "./types";

// ---------------------------------------------------------------- username

describe("username validation", () => {
  it("normalizes: trims, drops one @, lowercases", () => {
    expect(normalizeUsername("  @Breeze.Lifts ")).toBe("breeze.lifts");
    expect(normalizeUsername("@@x")).toBe("@x");
  });

  it.each(["abc", "a_b.c", "user123", "x".repeat(20), "_lead", "trail_", "9lives"])("accepts %s", (u) => {
    expect(validateUsername(u)).toEqual({ ok: true, value: u });
  });

  it.each([
    ["ab", "At least 3"],
    ["x".repeat(21), "At most 20"],
    ["has space", "Only letters"],
    ["dash-ed", "Only letters"],
    ["émile", "Only letters"],
    [".dot", "start or end"],
    ["dot.", "start or end"],
    ["a..b", "two dots"],
    ["admin", "reserved"],
    ["Dusk", "reserved"],
  ])("rejects %s", (u, reason) => {
    const r = validateUsername(u);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(reason);
  });

  it("reserved list covers the required names and is all valid-format lowercase", () => {
    for (const n of ["admin", "dusk", "support", "root", "api", "login", "help", "settings", "me", "null", "undefined", "system", "moderator"]) {
      expect(RESERVED_USERNAMES).toContain(n);
    }
    for (const n of RESERVED_USERNAMES) expect(n).toMatch(/^[a-z0-9_.]{2,20}$/);
  });

  it("display name: optional, collapsed whitespace, max 40", () => {
    expect(validateDisplayName("   ")).toEqual({ ok: true, value: null });
    expect(validateDisplayName("  Adi   K ")).toEqual({ ok: true, value: "Adi K" });
    expect(validateDisplayName("x".repeat(40)).ok).toBe(true);
    expect(validateDisplayName("x".repeat(41)).ok).toBe(false);
  });
});

// ---------------------------------------------------------------- scopes

describe("share scopes", () => {
  it("defaults to workouts + live", () => {
    expect(scopesFromRow({})).toEqual(DEFAULT_SCOPES);
    expect(scopesFromRow({ body: true, live: null })).toEqual({ workouts: true, live: true, body: true, nutrition: false });
  });
  it("summaries and toggles", () => {
    expect(scopeSummary(DEFAULT_SCOPES)).toBe("Workouts · Live");
    const none = { workouts: false, live: false, body: false, nutrition: false };
    expect(scopeSummary(none)).toBe("Nothing shared");
    expect(hasAnyScope(none)).toBe(false);
    expect(toggleScope(none, "nutrition", true).nutrition).toBe(true);
  });
  it("live card visible with live or workouts; history only with workouts", () => {
    const liveOnly = { workouts: false, live: true, body: false, nutrition: false };
    expect(seesLive(liveOnly)).toBe(true);
    expect(seesHistory(liveOnly)).toBe(false);
    expect(seesLive({ ...liveOnly, live: false, workouts: true })).toBe(true);
  });
});

// ---------------------------------------------------------------- errors

describe("toSocialError", () => {
  it("maps a missing RPC to not_migrated", () => {
    expect(toSocialError({ message: "Could not find the function", code: "PGRST202" }).code).toBe("not_migrated");
  });
  it("maps fetch failures to offline", () => {
    expect(toSocialError(new TypeError("Failed to fetch")).code).toBe("offline");
  });
  it("keeps server messages (e.g. raised by claim_username)", () => {
    const e = toSocialError({ message: "That username is taken. Try another.", code: "23505" });
    expect(e.code).toBe("server");
    expect(e.message).toBe("That username is taken. Try another.");
  });
});

// ---------------------------------------------------------------- overview fixtures

const NOW = Date.parse("2026-12-10T10:00:00.000Z");
const TODAY = "2026-12-10"; // Thursday

const sess = (id: string, over: Partial<SharedSessionRow> = {}): SharedSessionRow => ({
  id, name: "Push 1", date_key: "2026-12-08", status: "completed",
  started_at: "2026-12-08T09:00:00.000Z", ended_at: "2026-12-08T10:00:00.000Z",
  active_ms: 3_000_000, segment_started_at: null, last_seen_at: "2026-12-08T10:00:00.000Z",
  current_exercise_id: null, updated_at: "2026-12-08T10:00:00.000Z", ...over,
});

let n = 0;
const set = (session: string, we: string, ex: string, over: Partial<SharedSetRow> = {}): SharedSetRow => ({
  id: `set-${++n}`, session_id: session, workout_exercise_id: we, exercise_id: ex, sort_order: n,
  kind: "working", weight: 100, reps: 5, completed_at: "2026-12-08T09:30:00.000Z", ...over,
});

const EX: SharedExerciseRow[] = [
  { id: "back-squat", name: "Back squat", load_type: "weight" },
  { id: "barbell-row", name: "Barbell Row", load_type: "weight" },
  { id: "pull-up-assist", name: "Assisted pull-up", load_type: "assisted" },
];

describe("live session", () => {
  it("picks the freshest in-progress / paused session and ignores stale ones", () => {
    const fresh = sess("a", { status: "in_progress", last_seen_at: "2026-12-10T09:55:00.000Z", updated_at: "2026-12-10T09:55:00.000Z" });
    const stale = sess("b", { status: "paused", last_seen_at: new Date(NOW - LIVE_STALE_MS - 1000).toISOString(), updated_at: new Date(NOW - LIVE_STALE_MS - 1000).toISOString() });
    const done = sess("c", { status: "completed", last_seen_at: "2026-12-10T09:59:00.000Z", updated_at: "2026-12-10T09:59:00.000Z" });
    expect(pickLiveSession([stale, done, fresh], NOW)?.id).toBe("a");
    expect(pickLiveSession([stale, done], NOW)).toBeNull();
  });

  it("active time keeps running only while in progress", () => {
    const base = { active_ms: 600_000, segment_started_at: "2026-12-10T09:52:00.000Z" };
    expect(liveActiveMs({ ...base, status: "in_progress" }, NOW)).toBe(600_000 + 8 * 60_000);
    expect(liveActiveMs({ ...base, status: "paused" }, NOW)).toBe(600_000);
  });

  it("names the current exercise and the set they are on (warm-ups excluded)", () => {
    const live = sess("L", { name: "Pull 1", status: "in_progress", current_exercise_id: "we2", active_ms: 18 * 60_000, segment_started_at: null });
    const wes: SharedSessionExerciseRow[] = [
      { id: "we1", session_id: "L", exercise_id: "back-squat", sort_order: 0 },
      { id: "we2", session_id: "L", exercise_id: "barbell-row", sort_order: 1 },
    ];
    const sets = [
      set("L", "we2", "barbell-row", { kind: "warmup" }),
      set("L", "we2", "barbell-row"),
      set("L", "we2", "barbell-row", { completed_at: null }),
      set("L", "we2", "barbell-row", { completed_at: null }),
    ];
    const out = buildLive(live, wes, sets, exerciseInfo(EX), NOW);
    expect(out).toMatchObject({ name: "Pull 1", exerciseName: "Barbell Row", setNumber: 2, setTotal: 3, activeMs: 18 * 60_000 });
  });

  it("falls back to the first exercise with unfinished sets", () => {
    const live = sess("L", { status: "in_progress", current_exercise_id: null });
    const wes: SharedSessionExerciseRow[] = [
      { id: "we1", session_id: "L", exercise_id: "back-squat", sort_order: 0 },
      { id: "we2", session_id: "L", exercise_id: "barbell-row", sort_order: 1 },
    ];
    const sets = [set("L", "we1", "back-squat"), set("L", "we2", "barbell-row", { completed_at: null })];
    expect(buildLive(live, wes, sets, exerciseInfo(EX), NOW)).toMatchObject({ exerciseName: "Barbell Row", setNumber: 1, setTotal: 1 });
  });
});

describe("history aggregation", () => {
  const info = exerciseInfo(EX);
  const s1 = sess("s1", { date_key: "2026-12-08" });
  const s2 = sess("s2", { date_key: "2026-12-01", name: "Pull 1", active_ms: 0, started_at: "2026-12-01T09:00:00.000Z", ended_at: "2026-12-01T09:45:00.000Z" });
  const sets = [
    set("s1", "w1", "back-squat", { weight: 100, reps: 5 }),
    set("s1", "w1", "back-squat", { weight: 60, reps: 5, kind: "warmup" }),
    set("s1", "w1", "back-squat", { weight: 110, reps: 3 }),
    set("s1", "w2", "pull-up-assist", { weight: 20, reps: 8 }),
    set("s2", "w3", "barbell-row", { weight: 80, reps: 8 }),
    set("s2", "w3", "barbell-row", { weight: 90, reps: 15 }), // >12 reps: no e1RM
    set("s2", "w3", "barbell-row", { weight: 85, reps: 6, completed_at: null }), // not done
  ];

  it("recent sessions: newest first, volume excludes warm-ups and assisted, top sets by e1RM", () => {
    const recent = buildRecent([s2, s1], sets, [], info);
    expect(recent.map((r) => r.id)).toEqual(["s1", "s2"]);
    expect(recent[0].volumeKg).toBe(100 * 5 + 110 * 3);
    expect(recent[0].workingSets).toBe(3);
    expect(recent[0].topSets).toEqual([{ name: "Back squat", weight: 110, reps: 3 }]);
    expect(recent[0].exercises.map((e) => e.name)).toEqual(["Back squat", "Assisted pull-up"]);
    expect(recent[1].durationMs).toBe(45 * 60_000);
  });

  it("PRs: best e1RM per weighted exercise, highest first", () => {
    const prs = buildPrs(sets, info, new Map([["s1", "2026-12-08"], ["s2", "2026-12-01"]]));
    expect(prs.map((p) => p.exerciseId)).toEqual(["back-squat", "barbell-row"]);
    expect(prs[0]).toMatchObject({ weight: 110, reps: 3, e1rm: 121, dateKey: "2026-12-08" });
    expect(prs[1]).toMatchObject({ weight: 80, reps: 8 });
  });

  it("weekly consistency: 8 Monday weeks ending this week", () => {
    const weeks = buildWeeks([s1, s2, sess("x", { status: "abandoned", date_key: "2026-12-09" }), sess("old", { date_key: "2026-01-01" })], TODAY);
    expect(weeks).toHaveLength(8);
    expect(weeks[7]).toEqual({ weekStart: "2026-12-07", sessions: 1 });
    expect(weeks[6]).toEqual({ weekStart: "2026-11-30", sessions: 1 });
    expect(weeks[0].weekStart).toBe("2026-10-19");
  });
});

describe("body and food", () => {
  it("bodyweight: latest weigh-in per day, oldest first", () => {
    const out = buildBodyweight([
      { date_key: "2026-12-09", measured_at: "2026-12-09T07:00:00Z", weight_kg: 80.2 },
      { date_key: "2026-12-08", measured_at: "2026-12-08T07:00:00Z", weight_kg: 80.6 },
      { date_key: "2026-12-09", measured_at: "2026-12-09T20:00:00Z", weight_kg: 81 },
    ]);
    expect(out).toEqual([{ dateKey: "2026-12-08", weightKg: 80.6 }, { dateKey: "2026-12-09", weightKg: 81 }]);
  });

  it("nutrition: 7 days ending today, totals from snapshots, unknown stays null", () => {
    const snap = (cal: number | null) => ({
      name: "Oats", brand: null, servingQty: 100, servingUnit: "g", servingGrams: 100, source: "manual",
      nutrients: { calories: cal, protein: 10, carbs: 60, fat: 7, fiber: 10, micros: {} },
    });
    const days = buildNutrition([
      { date_key: "2026-12-10", quantity: 50, unit: "g", snapshot: snap(380) },
      { date_key: "2026-12-10", quantity: 100, unit: "g", snapshot: snap(380) },
      { date_key: "2026-12-09", quantity: 100, unit: "g", snapshot: snap(null) },
      { date_key: "2026-12-01", quantity: 100, unit: "g", snapshot: snap(380) }, // outside window
      { date_key: "2026-12-10", quantity: 1, unit: "g", snapshot: { junk: true } }, // malformed: skipped
    ], TODAY);
    expect(days).toHaveLength(7);
    expect(days[0].dateKey).toBe("2026-12-04");
    expect(days[6]).toMatchObject({ dateKey: "2026-12-10", calories: 570, protein: 15, entries: 2 });
    expect(days[5]).toMatchObject({ calories: null, protein: 10, entries: 1 });
  });
});

describe("buildOverview respects scopes", () => {
  const scopes = (over: Partial<ShareScopes>): ShareScopes => ({ workouts: false, live: false, body: false, nutrition: false, ...over });
  const live = sess("L", { status: "in_progress", last_seen_at: "2026-12-10T09:59:00.000Z", updated_at: "2026-12-10T09:59:00.000Z" });
  const input = {
    now: NOW, todayKey: TODAY,
    liveSessions: [live], sessions: [sess("s1")], sessionExercises: [], exercises: EX,
    sets: [set("s1", "w1", "back-squat")],
    bodyweights: [{ date_key: "2026-12-09", measured_at: "2026-12-09T07:00:00Z", weight_kg: 80 }],
    foodEntries: [],
  };

  it("live only: live card, no history, no body or food", () => {
    const o = buildOverview({ ...input, scopes: scopes({ live: true }) });
    expect(o.live?.sessionId).toBe("L");
    expect(o.recent).toEqual([]);
    expect(o.prs).toEqual([]);
    expect(o.weeks).toEqual([]);
    expect(o.lastTrainedAt).toBeNull();
    expect(o.bodyweight).toBeNull();
    expect(o.nutrition).toBeNull();
  });

  it("workouts + body + nutrition", () => {
    const o = buildOverview({ ...input, scopes: scopes({ workouts: true, body: true, nutrition: true }) });
    expect(o.recent).toHaveLength(1);
    expect(o.lastTrainedDateKey).toBe("2026-12-08");
    expect(o.bodyweight).toHaveLength(1);
    expect(o.nutrition).toHaveLength(7);
  });
});
