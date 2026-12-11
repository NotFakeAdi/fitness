"use client";
import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, Copy, Download, Share2, Trophy } from "lucide-react";
import { Button, Segmented, Skeleton, toast } from "@/components/ui";
import { MuscleFigure } from "@/features/exercises/muscle-map";
import { useMyProfile } from "@/features/social/hooks";
import { getDb } from "@/lib/db";
import { formatDateKey, formatDuration } from "@/lib/time";
import type { Exercise, WeightUnit, WorkoutSession } from "@/lib/types";
import { exerciseLoadType } from "@/lib/training/ops";
import { volumeOf } from "@/lib/training/stats";
import { exName, fmtLoad, fmtVolume } from "./hooks";
import { workoutShareData } from "./workout-share-data";

type View = "session" | "week" | "records";
const TABS: { value: View; label: string }[] = [{ value: "session", label: "Session" }, { value: "week", label: "Week" }, { value: "records", label: "Records" }];
const W = 400, H = 500;
const palette = ["--bg", "--surface", "--elevated", "--ink", "--ivory", "--muted", "--line", "--peach", "--rose", "--plum", "--lavender", "--good"];

function SvgText({ children, x, y, size = 16, color = "var(--ivory)", weight = 600, align = "start" }: {
  children: string | number; x: number; y: number; size?: number; color?: string; weight?: number; align?: "start" | "middle" | "end";
}) {
  return <text x={x} y={y} fontSize={size} fill={color} fontWeight={weight} textAnchor={align}>{children}</text>;
}

const short = (value: string, max: number) => value.length > max ? value.slice(0, max - 1) + "…" : value;

async function exportCard(svg: SVGSVGElement): Promise<Blob> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(W));
  copy.setAttribute("height", String(H));
  const style = getComputedStyle(svg);
  let source = new XMLSerializer().serializeToString(copy);
  for (const name of palette) {
    const value = style.getPropertyValue(name).trim();
    if (value) source = source.replaceAll("var(" + name + ")", value);
  }
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not render card"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = W * 3;
    canvas.height = H * 3;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not export card")), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WorkoutShare({ session, exercises, unit }: { session: WorkoutSession; exercises: Map<string, Exercise>; unit: WeightUnit }) {
  const history = useLiveQuery(async () => {
    const db = getDb();
    return { sessions: await db.sessions.toArray(), sets: await db.sets.toArray() };
  }, [session.id]);
  const { profile } = useMyProfile();
  const [view, setView] = React.useState<View>("session");
  const [includeUsername, setIncludeUsername] = React.useState(false);
  const [recordIndex, setRecordIndex] = React.useState(0);
  const [image, setImage] = React.useState<{ key: string; blob: Blob } | null>(null);
  const [exportError, setExportError] = React.useState(false);
  const svg = React.useRef<SVGSVGElement>(null);
  const touchStart = React.useRef<number | null>(null);
  const data = React.useMemo(() => history ? workoutShareData(session, history.sessions, history.sets, exercises) : null, [session, history, exercises]);
  const username = includeUsername && profile?.username ? "@" + profile.username : "";
  const record = data?.records[recordIndex] ?? data?.records[0];
  const exportKey = JSON.stringify([view, username, recordIndex, data, session.name, session.activeMs, unit, [...exercises].map(([id, exercise]) => [id, exercise.name, exercise.loadType, exercise.primaryMuscles, exercise.secondaryMuscles])]);
  React.useEffect(() => {
    if (!data || !svg.current) return;
    let active = true;
    exportCard(svg.current).then(blob => { if (active) { setImage({ key: exportKey, blob }); setExportError(false); } }, () => { if (active) setExportError(true); });
    return () => { active = false; };
  }, [data, exportKey]);
  if (!data) return <Skeleton className="mx-auto h-96 max-w-sm" />;

  const week = view === "week";
  const rows = week ? data.weekSets : data.sessionSets;
  const muscles = week ? data.weekMuscles : data.sessionMuscles;
  const volume = volumeOf(rows, set => exerciseLoadType(exercises.get(set.exerciseId), set.exerciseId));
  const daysCount = data.days.filter(day => day.ids.length > 0).length;
  const personalBests = rows.filter(set => set.isPr).length;
  const recordText = record ? (record.set.weight === null ? "" : fmtLoad(record.set.weight, unit, exerciseLoadType(exercises.get(record.set.exerciseId), record.set.exerciseId)) + " × ") + record.set.reps + (record.set.weight === null ? " reps" : "") : "";
  const chartValues = record ? [...record.history.map(set => set.reps ?? 0), record.set.reps ?? 0] : [];
  const chartMin = Math.min(...chartValues) - 1;
  const chartMax = Math.max(...chartValues) + 1;
  const points = chartValues.map((value, index) => ({ x: 48 + index * 304 / Math.max(1, chartValues.length - 1), y: 362 - (value - chartMin) / (chartMax - chartMin) * 104 }));
  const subtitle = week ? daysCount + " training days in the last 7 days" : session.name + " · " + formatDuration(session.activeMs) + " active";
  const shareText = view === "records" ? (record ? "Personal best — " + exName(exercises, record.set.exerciseId) + ": " + recordText : "No new personal records") : subtitle + "\n" + rows.length + " sets · " + fmtVolume(volume, unit) + " " + unit + " volume · " + personalBests + " PRs";
  const text = shareText + "\n" + (username ? username + " · " : "") + "dusk.";
  const file = image?.key === exportKey ? image.blob : null;
  const name = "dusk-" + view + "-" + session.dateKey + ".png";

  async function save() {
    try {
      const blob = file ?? (svg.current && await exportCard(svg.current));
      if (!blob) throw new Error();
      download(blob, name);
    } catch { toast.error("Could not save image"); }
  }
  async function share() {
    try {
      const attachment = file && new File([file], name, { type: "image/png" });
      if (attachment && navigator.canShare?.({ files: [attachment] })) {
        await navigator.share({ files: [attachment], title: "Dusk workout" });
      } else if (typeof navigator.share === "function") {
        await navigator.share({ text, title: "Dusk workout" });
      } else { await save(); }
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) toast.error("Could not share workout"); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text); toast.success("Workout text copied"); }
    catch { toast.error("Could not copy text"); }
  }

  return <div className="mx-auto w-full max-w-sm space-y-3">
    {session.status === "completed" && data.ordinal > 0 && <p className="text-center text-sm text-lavender">Workout #{data.ordinal}</p>}
    <div className="overflow-hidden rounded-2xl border border-line" onTouchStart={event => { touchStart.current = event.touches[0].clientX; }} onTouchEnd={event => {
      if (touchStart.current === null) return;
      const delta = event.changedTouches[0].clientX - touchStart.current;
      touchStart.current = null;
      if (Math.abs(delta) > 50) {
        const index = TABS.findIndex(tab => tab.value === view);
        setView(TABS[Math.max(0, Math.min(TABS.length - 1, index + (delta < 0 ? 1 : -1)))].value);
      }
    }}>
      <svg ref={svg} viewBox={"0 0 " + W + " " + H} xmlns="http://www.w3.org/2000/svg" width={W} height={H} className="block h-auto w-full touch-pan-y" fontFamily="Inter, Arial, sans-serif" role="img" aria-label={text}>
        <rect width={W} height={H} fill="var(--surface)" />
        <rect x={14} y={14} width={372} height={472} rx={16} fill="var(--elevated)" opacity=".4" />
        {view === "records" ? <>
          <g transform="translate(179 36)" stroke="var(--lavender)" strokeWidth="2.2" fill="none"><path d="M10 0h22v14c0 9-4 15-11 15s-11-6-11-15zM10 4H2v7c0 5 4 9 10 9M32 4h8v7c0 5-4 9-10 9M21 29v11m-11 0h22" strokeLinecap="round" strokeLinejoin="round" /></g>
          <SvgText x={200} y={106} size={22} align="middle">{record ? "Personal best" : "No new records"}</SvgText>
          {record ? <>
            <SvgText x={200} y={166} size={recordText.length > 18 ? 25 : 40} weight={800} align="middle">{recordText}</SvgText>
            <SvgText x={200} y={202} size={17} color="var(--lavender)" align="middle">{short(exName(exercises, record.set.exerciseId), 36)}</SvgText>
            <SvgText x={200} y={230} size={13} color="var(--muted)" align="middle">{record.previousBest === null ? "No earlier sets at this load" : "Previous best at this load · " + record.previousBest + " reps"}</SvgText>
            {points.length > 1 ? <>
              <SvgText x={48} y={255} size={12} color="var(--muted)">Reps at this load</SvgText>
              <path d="M48 370H352" stroke="var(--line)" />
              <polyline points={points.map(point => point.x + "," + point.y).join(" ")} fill="none" stroke="var(--lavender)" strokeWidth="2.5" strokeLinejoin="round" />
              {points.map((point, i) => <g key={i}><circle cx={point.x} cy={point.y} r={4.5} fill="var(--lavender)" /><SvgText x={point.x} y={point.y - 10} align="middle" size={12} color="var(--ivory)">{chartValues[i]}</SvgText></g>)}
              <SvgText x={48} y={389} size={11} color="var(--muted)">Earlier sessions</SvgText>
              <SvgText x={352} y={389} size={11} color="var(--muted)" align="end">Today</SvgText>
            </> : <SvgText x={200} y={327} align="middle" color="var(--muted)">Trend appears with more sessions</SvgText>}
          </> : <SvgText x={200} y={165} align="middle" color="var(--muted)">Keep showing up.</SvgText>}
        </> : <>
          <SvgText x={30} y={48} size={19} weight={800}>{week ? "Training week" : short(session.name, 16)}</SvgText>
          <SvgText x={370} y={46} align="end" color="var(--muted)" size={10}>{formatDateKey(session.dateKey, { day: "numeric", month: "short", year: "numeric" })}</SvgText>
          <rect x={24} y={66} width={352} height={76} rx={12} fill="var(--bg)" />
          {[
            { value: week ? String(data.weeklyCount) : formatDuration(session.activeMs), label: week ? "Workouts" : "Active time" },
            { value: String(rows.length), label: "Working sets" },
            { value: fmtVolume(volume, unit), label: "Volume (" + unit + ")" },
            { value: String(personalBests), label: "PRs" },
          ].map((stat, i) => <g key={stat.label}>
            {i > 0 && <path d={"M" + (24 + 88 * i) + " 82v44"} stroke="var(--line)" />}
            <SvgText x={68 + 88 * i} y={105} align="middle" size={stat.value.length > 7 ? 13 : 21} weight={800} color="var(--good)">{stat.value}</SvgText>
            <SvgText x={68 + 88 * i} y={124} align="middle" size={10} color="var(--muted)">{stat.label}</SvgText>
          </g>)}
          <SvgText x={200} y={164} align="middle" color="var(--muted)" size={11}>MUSCLES TRAINED</SvgText>
          {muscles.primary.size || muscles.secondary.size ? <>
            <MuscleFigure {...muscles} x={79} y={177} width={115} height={210} />
            <MuscleFigure {...muscles} back x={206} y={177} width={115} height={210} />
          </> : <SvgText x={200} y={283} align="middle" color="var(--muted)">No muscle data for these sets</SvgText>}
          {data.days.map((day, i) => <g key={day.date}>
            <SvgText x={50 + 50 * i} y={401} align="middle" size={11} color="var(--muted)">{day.label}</SvgText>
            <circle cx={50 + 50 * i} cy={419} r={11} fill={day.ids.length ? "var(--good)" : "none"} stroke={day.ids.length ? "var(--good)" : "var(--lavender)"} />
            {!!day.ids.length && <path d={"M" + (45 + 50 * i) + " 419l4 4 7-8"} stroke="var(--bg)" strokeWidth="2" fill="none" strokeLinecap="round" />}
          </g>)}
          <SvgText x={200} y={449} align="middle" color="var(--good)" size={13}>{daysCount + " training days in the last 7 days"}</SvgText>
        </>}
        <path d="M24 460H376" stroke="var(--line)" />
        <SvgText x={28} y={480} size={17} weight={800}>dusk.</SvgText>
        <SvgText x={372} y={480} align="end" size={12} color="var(--muted)">{short(username, 30)}</SvgText>
      </svg>
    </div>
    <Segmented value={view} onChange={setView} options={TABS} className="w-full" />
    {view === "records" && data.records.length > 1 && <label className="flex items-center justify-between gap-2 text-sm">Record
      <select className="max-w-[75%] rounded-lg border border-line bg-surface p-2" value={recordIndex} onChange={event => setRecordIndex(Number(event.target.value))}>{data.records.map((entry, i) => <option key={entry.set.id} value={i}>{exName(exercises, entry.set.exerciseId)} · {entry.set.reps} reps</option>)}</select>
    </label>}
    {profile?.username && <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={includeUsername} onChange={event => setIncludeUsername(event.target.checked)} className="accent-peach" /> Include @{profile.username}</label>}
    <div className="grid grid-cols-3 gap-2">
      <Button variant="outline" disabled={!file && !exportError} className="h-16 flex-col gap-1 px-1 text-xs" onClick={share}><Share2 className="size-5" />Share</Button>
      <Button variant="outline" className="h-16 flex-col gap-1 px-1 text-xs" onClick={save}><Download className="size-5" />Save image</Button>
      <Button variant="outline" className="h-16 flex-col gap-1 px-1 text-xs" onClick={copy}><Copy className="size-5" />Copy text</Button>
    </div>
    {view === "records" && !record && <p className="flex items-center justify-center gap-2 text-xs text-muted"><Trophy className="size-4" /> Records appear when you beat a previous result.</p>}
    <p className="flex items-center justify-center gap-1 text-xs text-muted"><Check className="size-3 text-good" /> Workout saved</p>
  </div>;
}
