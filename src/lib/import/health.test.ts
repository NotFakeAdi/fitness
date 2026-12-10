import { beforeEach, describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { FitnessDB, __setDb, getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { defaultSettings } from "@/lib/settings";
import { planHealthImport, parseWorkout } from "./health";
import { effortFromLoad, effortFromZones, hrZoneSeconds, resolveMaxHr, zoneOf } from "./health-effort";
import { HealthXmlScanner, parseAttrs, parseHealthDate, streamHealthText } from "./health-scan";

const TZ = "Asia/Kolkata";

let dbn = 0;
beforeEach(async () => {
  __setDb(new FitnessDB(`test-health-${++dbn}`));
  await repo.create("settings", defaultSettings(new Date().toISOString()));
});

// ------------------------------------------------------------------ synthetic export

/** "2024-12-10 18:30:12 +0530" for an IST wall time. */
function ist(y: number, mo: number, d: number, h: number, mi: number, s = 0) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${y}-${p(mo)}-${p(d)} ${p(h)}:${p(mi)}:${p(s)} +0530`;
}

function hrRecords(from: string, minutes: number, bpm: (i: number) => number, everySec = 10) {
  const start = parseHealthDate(from);
  let out = "";
  for (let t = 0; t < minutes * 60; t += everySec) {
    const ms = start + t * 1000;
    const d = new Date(ms + 5.5 * 3_600_000); // render as IST wall time
    const s = ist(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
    out += ` <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Aditya&#8217;s Apple Watch" sourceVersion="11.1" unit="count/min" creationDate="${s}" startDate="${s}" endDate="${s}" value="${bpm(t / everySec)}">\n  <MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="0"/>\n </Record>\n`;
  }
  return out;
}

function buildXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation|Workout|ActivitySummary|ClinicalRecord)*)>
<!ATTLIST Record type CDATA #REQUIRED>
<!ELEMENT Workout ((MetadataEntry|WorkoutEvent|WorkoutRoute|WorkoutStatistics)*)>
]>
<HealthData locale="en_IN">
 <ExportDate value="2024-12-15 10:00:00 +0530"/>
 <Me HKCharacteristicTypeIdentifierDateOfBirth="1998-01-01" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexMale"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Health" unit="lb" creationDate="${ist(2024, 12, 9, 7, 0)}" startDate="${ist(2024, 12, 9, 7, 0)}" endDate="${ist(2024, 12, 9, 7, 0)}" value="176.37"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Withings" unit="kg" creationDate="${ist(2024, 12, 10, 6, 0)}" startDate="${ist(2024, 12, 10, 6, 0)}" endDate="${ist(2024, 12, 10, 6, 0)}" value="80.4"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Withings" unit="kg" creationDate="${ist(2024, 12, 10, 21, 0)}" startDate="${ist(2024, 12, 10, 21, 0)}" endDate="${ist(2024, 12, 10, 21, 0)}" value="80.9"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Withings" unit="kg" creationDate="${ist(2024, 12, 12, 6, 0)}" startDate="${ist(2024, 12, 12, 6, 0)}" endDate="${ist(2024, 12, 12, 6, 0)}" value="80.1"/>
 <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="${ist(2024, 12, 10, 0, 5)}" endDate="${ist(2024, 12, 10, 23, 55)}" value="60"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="${ist(2024, 12, 10, 8, 0)}" endDate="${ist(2024, 12, 10, 8, 5)}" value="420"/>
${hrRecords(ist(2024, 12, 10, 18, 30), 45, (i) => 110 + (i % 30))}
${hrRecords(ist(2024, 12, 11, 7, 0), 30, () => 150)}
${hrRecords(ist(2024, 12, 12, 19, 0), 50, (i) => 100 + (i % 40))}
 <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="45" durationUnit="min" sourceName="Bevel" sourceVersion="2.3" device="&lt;&lt;HKDevice&gt;&gt;, name:Apple Watch" creationDate="${ist(2024, 12, 10, 19, 16)}" startDate="${ist(2024, 12, 10, 18, 30)}" endDate="${ist(2024, 12, 10, 19, 15)}">
  <MetadataEntry key="HKIndoorWorkout" value="1"/>
  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="${ist(2024, 12, 10, 18, 30)}" duration="10" durationUnit="min"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="${ist(2024, 12, 10, 18, 30)}" endDate="${ist(2024, 12, 10, 19, 15)}" sum="310.4" unit="Cal"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierBasalEnergyBurned" startDate="${ist(2024, 12, 10, 18, 30)}" endDate="${ist(2024, 12, 10, 19, 15)}" sum="75.6" unit="Cal"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="${ist(2024, 12, 10, 18, 30)}" endDate="${ist(2024, 12, 10, 19, 15)}" average="124.6" minimum="110" maximum="139" unit="count/min"/>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" totalDistance="3.1" totalDistanceUnit="mi" totalEnergyBurned="350" totalEnergyBurnedUnit="kcal" sourceName="Aditya&#8217;s Apple Watch" startDate="${ist(2024, 12, 11, 7, 0)}" endDate="${ist(2024, 12, 11, 7, 30)}">
  <WorkoutRoute sourceName="Watch" startDate="${ist(2024, 12, 11, 7, 0)}" endDate="${ist(2024, 12, 11, 7, 30)}">
   <FileReference path="/workout-routes/route_2024-12-11_7.00am.gpx"/>
  </WorkoutRoute>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeFunctionalStrengthTraining" duration="50" durationUnit="min" sourceName="Bevel" startDate="${ist(2024, 12, 12, 19, 0)}" endDate="${ist(2024, 12, 12, 19, 50)}">
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="280" unit="kcal"/>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeYoga" duration="20" durationUnit="min" sourceName="Dusk" startDate="${ist(2024, 12, 13, 8, 0)}" endDate="${ist(2024, 12, 13, 8, 20)}"/>
 <ActivitySummary dateComponents="2024-12-10" activeEnergyBurned="500"/>
</HealthData>
`;
}

/** A stream that emits the bytes in tiny pieces, to split every element across chunk boundaries. */
function tinyStream(bytes: Uint8Array, size: number) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i >= bytes.length) { c.close(); return; }
      c.enqueue(bytes.slice(i, i + size));
      i += size;
    },
  });
}

/** Blob whose stream() emits `size`-byte chunks. */
function chunkedBlob(bytes: Uint8Array, size: number): Blob {
  const blob = new Blob([bytes as BlobPart]);
  Object.defineProperty(blob, "stream", { value: () => tinyStream(bytes, size) });
  return blob;
}

const zipOf = (xml: string) => zipSync({ "apple_health_export/export.xml": strToU8(xml), "apple_health_export/export_cda.xml": strToU8("<x/>") });

/** A Dusk-logged Hevy/native session 18:35-19:20 IST on 10 Dec 2024 (overlaps the Bevel workout). */
async function seedDuskSession(metrics: object | null = null) {
  return repo.create("sessions", {
    programId: null, programDayId: null, programDayOrder: null, name: "Push A", dateKey: "2024-12-10",
    programWeek: null, isCalibration: false, isDeload: false, status: "completed",
    startedAt: new Date(parseHealthDate(ist(2024, 12, 10, 18, 35))).toISOString(),
    endedAt: new Date(parseHealthDate(ist(2024, 12, 10, 19, 20))).toISOString(),
    activeMs: 45 * 60_000, pausedMs: 0, interruptedMs: 0, segmentStartedAt: null, lastSeenAt: null,
    currentExerciseId: null, restTimer: null, notes: "", safetyAck: true, stoppedForSafety: false,
    metrics: metrics as never,
  });
}

// ------------------------------------------------------------------ unit pieces

describe("health-scan", () => {
  it("parses Health dates with offsets", () => {
    expect(new Date(parseHealthDate("2024-12-10 18:30:12 +0530")).toISOString()).toBe("2024-12-10T13:00:12.000Z");
    expect(new Date(parseHealthDate("2024-12-10 08:00:00 -0800")).toISOString()).toBe("2024-12-10T16:00:00.000Z");
  });

  it("decodes attribute entities", () => {
    expect(parseAttrs(`<Record sourceName="A&#8217;s &amp; &lt;Watch&gt;" value="1"/>`)).toEqual({ sourceName: "A’s & <Watch>", value: "1" });
  });

  it("scanner emits the same elements whatever the text chunking", () => {
    const xml = buildXml();
    const collect = (step: number) => {
      const recs: string[] = [], wos: string[] = [];
      const sc = new HealthXmlScanner({ record: (t) => recs.push(t), workout: (x) => wos.push(x) });
      for (let i = 0; i < xml.length; i += step) sc.push(xml.slice(i, i + step));
      sc.end();
      return { recs, wos };
    };
    const whole = collect(xml.length);
    expect(whole.wos).toHaveLength(4);
    expect(whole.wos[0]).toContain("</Workout>");
    for (const step of [1, 2, 3, 7, 64]) expect(collect(step)).toEqual(whole);
  });

  it("streams a zip split into 3-byte chunks and skips other entries", async () => {
    const xml = buildXml();
    let text = "";
    const res = await streamHealthText(tinyStream(zipOf(xml), 3), 0, (t) => { text += t; });
    expect(res.kind).toBe("zip");
    expect(text).toBe(xml); // includes multi-byte chars split across chunks
  });

  it("rejects a zip without export.xml", async () => {
    const z = zipSync({ "other.txt": strToU8("hi") });
    await expect(streamHealthText(tinyStream(z, 5), 0, () => {})).rejects.toThrow(/export\.xml/);
  });
});

describe("health-effort", () => {
  it("zones use HR reserve when resting HR is known, % max otherwise", () => {
    expect(zoneOf(95, 190, null)).toBe(1); // 50 %
    expect(zoneOf(175, 190, null)).toBe(5); // 92 %
    expect(zoneOf(125, 190, 60)).toBe(1); // (125-60)/130 = 50 % of reserve
    expect(zoneOf(125, 190, null)).toBe(2); // 66 % of max
  });

  it("zone seconds cap gaps and the log curve stays in 0-21", () => {
    const ts = [0, 10, 20, 200]; // 180 s gap capped at 30
    const z = hrZoneSeconds(ts, [180, 180, 180, 180], 0, 1000, 190, null);
    expect(z).toEqual([0, 0, 0, 0, 10 + 10 + 30 + 5]);
    expect(effortFromLoad(0)).toBe(0);
    expect(effortFromLoad(1200)).toBe(21);
    expect(effortFromLoad(5000)).toBe(21);
    expect(effortFromZones([0, 3600, 0, 0, 0])).toBeCloseTo(7.6, 1);
    expect(resolveMaxHr(175, 30)).toBe(190);
    expect(resolveMaxHr(195, 30)).toBe(195);
    expect(resolveMaxHr(181, null)).toBe(181);
  });
});

describe("parseWorkout", () => {
  it("prefers WorkoutStatistics, falls back to legacy totals", () => {
    const xml = buildXml();
    const wos: string[] = [];
    const sc = new HealthXmlScanner({ workout: (x) => wos.push(x) });
    sc.push(xml); sc.end();
    const bevel = parseWorkout(wos[0])!;
    expect(bevel).toMatchObject({ sourceName: "Bevel", avgHr: 124.6, minHr: 110, maxHr: 139, durationMin: 45 });
    expect(bevel.activeKcal).toBeCloseTo(310.4);
    expect(bevel.basalKcal).toBeCloseTo(75.6);
    const run = parseWorkout(wos[1])!;
    expect(run.sourceName).toBe("Aditya’s Apple Watch");
    expect(run.distanceKm).toBeCloseTo(4.989, 2);
    expect(run.activeKcal).toBe(350);
  });
});

// ------------------------------------------------------------------ end to end

describe("planHealthImport", () => {
  it("plans and applies a zip: new strength session, merge, run, bodyweights; re-import dedupes", async () => {
    const hevy = await seedDuskSession({ source: "hevy", sourceApp: "Hevy", externalId: "hevy:abc" });
    await repo.create("bodyweights", { dateKey: "2024-12-12", measuredAt: new Date().toISOString(), weightKg: 79, note: "" });

    const progress: number[] = [];
    const plan = await planHealthImport(chunkedBlob(zipOf(buildXml()), 5), { timeZone: TZ, onProgress: (f) => progress.push(f) });
    expect(progress.length).toBeGreaterThan(10);
    expect(progress.at(-1)).toBe(1);
    expect(plan.preview).toMatchObject({
      source: "apple_health",
      workouts: 1, // functional strength on 12 Dec
      merged: 1, // Bevel strength -> the Hevy session
      cardio: 1, // run
      bodyweights: 2, // 9 Dec (lb) + 10 Dec (latest); 12 Dec already logged
      duplicates: 1, // the 12 Dec bodyweight
      sets: 0,
      newExercises: [],
      dateRange: { from: "2024-12-09", to: "2024-12-12" },
    });
    expect(plan.preview.warnings).toEqual([]);

    // Nothing written before apply.
    expect(await getDb().cardio.count()).toBe(0);

    const done = await plan.apply();
    expect(done).toMatchObject({ workouts: 1, merged: 1, cardio: 1, bodyweights: 2 });

    const db = getDb();
    const merged = (await db.sessions.get(hevy.id))!;
    expect(merged.metrics).toMatchObject({ source: "hevy", sourceApp: "Hevy", externalId: "hevy:abc", avgHr: 125, maxHr: 139, minHr: 110, activeKcal: 310, totalKcal: 386 });
    expect(merged.metrics!.hrZonesSec).toHaveLength(5);
    expect(merged.metrics!.externalIds).toEqual([`health:HKWorkoutActivityTypeTraditionalStrengthTraining|${ist(2024, 12, 10, 18, 30)}`]);
    expect(merged.metrics!.hrZonesSec!.every(Number.isInteger)).toBe(true);
    expect(JSON.stringify(merged.metrics).length).toBeLessThan(8000);
    expect(merged.metrics!.effort).toBeGreaterThan(0);
    expect(merged.metrics!.effort).toBeLessThanOrEqual(21);

    const created = (await db.sessions.toArray()).find((s) => s.id !== hevy.id)!;
    expect(created).toMatchObject({ name: "Functional strength", status: "completed", dateKey: "2024-12-12", activeMs: 50 * 60_000 });
    expect(created.metrics).toMatchObject({ source: "apple_health", sourceApp: "Bevel", activityType: "HKWorkoutActivityTypeFunctionalStrengthTraining", activeKcal: 280, minHr: 100, maxHr: 139 });
    expect(created.metrics!.externalId).toBe(`health:HKWorkoutActivityTypeFunctionalStrengthTraining|${ist(2024, 12, 12, 19, 0)}`);
    expect(created.metrics!.avgHr).toBeGreaterThan(100); // computed from samples (no HR statistics)

    const [run] = await db.cardio.toArray();
    expect(run).toMatchObject({ type: "run", durationMin: 30, dateKey: "2024-12-11", avgHr: 150 });
    expect(run.distanceKm).toBeCloseTo(4.99, 2);
    expect(run.metrics!.sourceApp).toBe("Aditya’s Apple Watch");

    const bw = (await db.bodyweights.toArray()).filter((b) => b.note === "Apple Health").sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    expect(bw.map((b) => [b.dateKey, b.weightKg])).toEqual([["2024-12-09", 80], ["2024-12-10", 80.9]]);

    // Writes went through repo -> outbox.
    expect(await db.outbox.where("table").equals("cardio").count()).toBe(1);

    // Applying the same plan again is safe.
    const again = await plan.apply();
    expect(again).toMatchObject({ workouts: 0, merged: 0, cardio: 0, bodyweights: 0 });

    // A fresh import of the same export finds everything already there (bare XML this time).
    const plan2 = await planHealthImport(new Blob([buildXml()]), { timeZone: TZ });
    expect(plan2.preview).toMatchObject({ workouts: 0, merged: 0, cardio: 0, bodyweights: 0, duplicates: 6 });
    expect(plan2.preview.warnings).toContain("Everything in this export is already in Dusk.");
  });

  it("merging into a native Dusk session marks it as Health data; deleted imports are not resurrected", async () => {
    const native = await seedDuskSession(null);
    const plan = await planHealthImport(new Blob([buildXml()]), { timeZone: TZ });
    await plan.apply();
    const s = (await getDb().sessions.get(native.id))!;
    expect(s.metrics).toMatchObject({ source: "apple_health", sourceApp: "Bevel", avgHr: 125 });
    expect(s.metrics!.externalId).toBeUndefined();
    expect(s.metrics!.externalIds).toHaveLength(1);

    const [run] = await getDb().cardio.toArray();
    await repo.remove("cardio", run.id);
    const plan2 = await planHealthImport(new Blob([buildXml()]), { timeZone: TZ });
    expect(plan2.preview.cardio).toBe(0);
    expect(plan2.preview.merged).toBe(0);
  });

  it("treats ids in metrics.externalIds as known (Health session later filled by Hevy)", async () => {
    const healthId = `health:HKWorkoutActivityTypeTraditionalStrengthTraining|${ist(2024, 12, 10, 18, 30)}`;
    const s = await seedDuskSession({ source: "hevy", sourceApp: "Hevy", externalId: "hevy:xyz", externalIds: [healthId], avgHr: 120 });
    const plan = await planHealthImport(new Blob([buildXml()]), { timeZone: TZ });
    expect(plan.preview.merged).toBe(0);
    expect(plan.preview.workouts).toBe(1); // only the 12 Dec functional strength
    await plan.apply();
    expect((await getDb().sessions.get(s.id))!.metrics).toMatchObject({ externalId: "hevy:xyz", externalIds: [healthId], avgHr: 120 });
  });

  it("warns when an export has no workouts", async () => {
    const xml = `<?xml version="1.0"?><HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="${ist(2024, 1, 1, 8, 0)}" value="70"/></HealthData>`;
    const plan = await planHealthImport(new Blob([xml]), { timeZone: TZ });
    expect(plan.preview.warnings).toContain("No workouts found in this export.");
    expect(plan.preview.bodyweights).toBe(1);
  });

  it("keeps one recording when two apps wrote the same workout", async () => {
    const w = (src: string, stats: string) => `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="${src}" startDate="${ist(2024, 3, 1, 7, 0)}" endDate="${ist(2024, 3, 1, 7, 30)}">${stats}</Workout>`;
    const xml = `<HealthData>${w("Strava", "")}${w("Watch", `<WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="150" minimum="120" maximum="170" unit="count/min"/>`)}</HealthData>`;
    const plan = await planHealthImport(new Blob([xml]), { timeZone: TZ });
    expect(plan.preview).toMatchObject({ cardio: 1, duplicates: 1 });
    await plan.apply();
    const [c] = await getDb().cardio.toArray();
    expect(c.metrics!.sourceApp).toBe("Watch");
  });
});
