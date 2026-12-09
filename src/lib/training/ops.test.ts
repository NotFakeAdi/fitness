import { beforeEach, describe, expect, it } from "vitest";
import { FitnessDB, __setDb, getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { defaultSettings } from "@/lib/settings";
import { buildSeedProgram, PROGRAM_ID } from "@/lib/seed/program";
import { acceptRecommendation, completeRestDay, completeSet, dismissRecommendation, finishWorkout, startProgramWorkout, abandonWorkout } from "./ops";
import { rotationState } from "./rotation";

let dbn = 0;
beforeEach(async () => {
  __setDb(new FitnessDB(`test-training-${++dbn}`));
  const t = new Date().toISOString();
  await repo.create("settings", defaultSettings(t));
  await repo.create("programs", buildSeedProgram(t));
});

async function program() {
  return (await getDb().programs.get(PROGRAM_ID))!;
}

describe("workout flow (fake-indexeddb)", () => {
  it("starts a programme day with prescribed sets (calibration week: 1 back-off)", async () => {
    const p = await program();
    const s = await startProgramWorkout(p, p.days[2], "2026-12-04"); // Legs A, week 1
    expect(s.isCalibration).toBe(true);
    const sets = await getDb().sets.where("sessionId").equals(s.id).toArray();
    const squat = sets.filter((x) => x.exerciseId === "back-squat").sort((a, b) => a.order - b.order);
    expect(squat.map((x) => x.kind)).toEqual(["top", "backoff"]);
    expect(squat[0]).toMatchObject({ targetWeight: 85, targetRir: 3 });
    // A second start while one is live returns the live one.
    const again = await startProgramWorkout(p, p.days[3], "2026-12-04");
    expect(again.id).toBe(s.id);
  });

  it("recommendations are pending until accepted; only accept changes the programme", async () => {
    const p = await program();
    const s = await startProgramWorkout(p, p.days[2], "2026-12-11"); // week 2
    const top = (await getDb().sets.where("sessionId").equals(s.id).toArray()).find((x) => x.exerciseId === "back-squat" && x.kind === "top")!;
    await completeSet(top.id, { weight: 85, reps: 6, rir: 2 });
    const res = await finishWorkout(s.id);
    const rec = res.created.find((r) => r.exerciseId === "back-squat")!;
    expect(rec.kind).toBe("increase");
    expect(rec.toWeight).toBe(87.5);
    expect(rec.status).toBe("pending");

    const before = (await program()).days[2].exercises[0];
    expect(before.startWeight).toBe(85); // not changed silently

    await acceptRecommendation(rec.id);
    const after = await program();
    expect(after.days[2].exercises[0].startWeight).toBe(87.5);
    expect(after.days[2].exercises[0].backoffStartWeight).toBe(80);
    expect(after.changelog?.at(-1)).toMatchObject({ from: 85, to: 87.5, recommendationId: rec.id });
    expect((await getDb().recommendations.get(rec.id))!.status).toBe("accepted");
  });

  it("dismiss leaves the programme untouched", async () => {
    const p = await program();
    const s = await startProgramWorkout(p, p.days[2], "2026-12-11");
    const top = (await getDb().sets.where("sessionId").equals(s.id).toArray()).find((x) => x.exerciseId === "back-squat" && x.kind === "top")!;
    await completeSet(top.id, { weight: 85, reps: 6, rir: 2 });
    const { created } = await finishWorkout(s.id);
    await dismissRecommendation(created[0].id);
    expect((await program()).days[2].exercises[0].startWeight).toBe(85);
  });

  it("stopped-for-safety sessions are abandoned and never feed progression", async () => {
    const p = await program();
    const s = await startProgramWorkout(p, p.days[2], "2026-12-11");
    const top = (await getDb().sets.where("sessionId").equals(s.id).toArray()).find((x) => x.exerciseId === "back-squat" && x.kind === "top")!;
    await completeSet(top.id, { weight: 85, reps: 2, rir: 0 });
    await abandonWorkout(s.id, { safety: true });
    const row = (await getDb().sessions.get(s.id))!;
    expect(row.status).toBe("abandoned");
    expect(row.stoppedForSafety).toBe(true);
    expect(await getDb().recommendations.count()).toBe(0);
  });

  it("rest day is recorded as a completed session and advances the rotation", async () => {
    const p = await program();
    const rest = p.days.find((d) => d.kind === "rest")!;
    await completeRestDay(p, rest, "2026-12-08");
    const sessions = await getDb().sessions.toArray();
    const r = rotationState(p, sessions, "2026-12-08");
    expect(r.doneToday).toBe(true);
    expect(r.next?.name).toBe("Push 1");
  });
});
