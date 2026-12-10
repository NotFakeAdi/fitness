"use client";
/* eslint-disable @next/next/no-img-element -- local Blob URLs, nothing for next/image to optimise */
import * as React from "react";
import { Camera, HardDrive, ImagePlus, SplitSquareHorizontal, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState, Field, Input, NativeSelect, Sheet, Textarea, toast } from "@/components/ui";
import { useToday } from "@/lib/settings";
import { formatDateKey } from "@/lib/time";
import type { DateKey, ProgressPhoto } from "@/lib/types";
import { cn } from "@/lib/cn";
import { compressPhoto } from "@/lib/progress/photo-compress";
import { usePhotos } from "./data";
import { createRec, softDelete } from "./write";
import { capitalize } from "./format";

const POSES = ["front", "side", "back"];
const MAX_BYTES = 15 * 1024 * 1024;

// One object URL per photo revision; older revisions are revoked when replaced.
const urlCache = new Map<string, { key: string; url: string }>();
function photoUrl(p: ProgressPhoto): string {
  const key = `${p.rev}:${p.updatedAt}`;
  const hit = urlCache.get(p.id);
  if (hit && hit.key === key) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url);
  const url = URL.createObjectURL(p.blob);
  urlCache.set(p.id, { key, url });
  return url;
}

export const StoredLocallyNote = ({ className }: { className?: string }) => (
  <p className={cn("flex items-start gap-1.5 text-xs text-muted", className)}>
    <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
    Stored on this device only — not synced or backed up to the cloud. Clearing site data or losing the device deletes them.
  </p>
);

export function PhotosSection() {
  const photos = usePhotos();
  const [pending, setPending] = React.useState<File | null>(null);
  const [view, setView] = React.useState<ProgressPhoto | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const cameraRef = React.useRef<HTMLInputElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("That file isn't an image");
    if (f.size > MAX_BYTES) return toast.error("Image is too large", { body: "Pick one under 15 MB." });
    setPending(f);
  };

  const byDate = React.useMemo(() => {
    const m = new Map<DateKey, ProgressPhoto[]>();
    for (const p of [...(photos ?? [])].reverse()) m.set(p.dateKey, [...(m.get(p.dateKey) ?? []), p]);
    return [...m.entries()];
  }, [photos]);

  return (
    <Card id="photos" className="scroll-mt-24">
      <CardTitle action={
        <div className="flex flex-wrap justify-end gap-2">
          {(photos?.length ?? 0) >= 2 && <Button size="sm" variant="secondary" onClick={() => setCompareOpen(true)}><SplitSquareHorizontal className="h-4 w-4" /> Compare</Button>}
          <Button size="sm" variant="secondary" onClick={() => cameraRef.current?.click()} className="sm:hidden"><Camera className="h-4 w-4" /> Camera</Button>
          <Button size="sm" onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" /> Add photo</Button>
        </div>
      }>Progress photos</CardTitle>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} aria-label="Take a progress photo" />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} aria-label="Choose a progress photo" />
      <StoredLocallyNote className="mb-4" />

      {!photos ? null : photos.length === 0 ? (
        <EmptyState icon={<Camera className="h-8 w-8" />} title="No photos yet" body="Same light, same spot, same poses each time makes comparisons honest." />
      ) : (
        <div className="space-y-4">
          {byDate.map(([date, ps]) => (
            <div key={date}>
              <p className="mb-2 text-xs font-semibold text-muted">{formatDateKey(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {ps.map((p) => (
                  <button key={p.id} type="button" onClick={() => setView(p)} className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-line bg-bg/60">
                    <img src={photoUrl(p)} alt={`${p.pose} photo, ${formatDateKey(p.dateKey)}`} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
                    <span className="absolute inset-x-1 bottom-1 truncate rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-ivory">{p.pose}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <PhotoSaveSheet file={pending} onClose={() => setPending(null)} />
      <Sheet open={!!view} onOpenChange={(v) => !v && setView(null)} title={view ? `${capitalize(view.pose)} · ${formatDateKey(view.dateKey)}` : "Photo"} wide>
        {view && (
          <div className="space-y-3">
            <img src={photoUrl(view)} alt={`${view.pose} photo`} className="mx-auto max-h-[65dvh] rounded-xl object-contain" />
            {view.note && <p className="text-sm text-muted">{view.note}</p>}
            <div className="flex justify-end">
              <Button variant="danger" onClick={async () => { await softDelete("photos", view.id, "Photo"); setView(null); }}><Trash2 className="h-4 w-4" /> Delete</Button>
            </div>
          </div>
        )}
      </Sheet>
      <Sheet open={compareOpen} onOpenChange={setCompareOpen} title="Compare photos" description="Drag the slider to reveal one over the other." wide>
        {photos && photos.length >= 2 && <CompareView photos={photos} />}
      </Sheet>
    </Card>
  );
}

function PhotoSaveSheet({ file, onClose }: { file: File | null; onClose: () => void }) {
  return (
    <Sheet open={!!file} onOpenChange={(v) => !v && onClose()} title="Save progress photo">
      {file && <PhotoSaveForm key={file.name + file.size + file.lastModified} file={file} onDone={onClose} />}
    </Sheet>
  );
}

function PhotoSaveForm({ file, onDone }: { file: File; onDone: () => void }) {
  const today = useToday();
  const [pose, setPose] = React.useState("front");
  const [custom, setCustom] = React.useState("");
  const [date, setDate] = React.useState<DateKey>(today);
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [preview, setPreview] = React.useState<string | null>(null);
  React.useEffect(() => {
    const u = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- object URL must be created and revoked together
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = pose === "other" ? custom.trim().toLowerCase() || "other" : pose;
    setSaving(true);
    try {
      // Shrink to 1080 px WebP/JPEG first; falls back to the original file.
      const blob = await compressPhoto(file);
      await createRec("photos", { dateKey: date, pose: label, blob, mime: blob.type || file.type || "image/jpeg", note: note.trim() });
      toast.success("Photo saved on this device");
      onDone();
    } catch (err) {
      toast.error("Could not save the photo", { body: String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      {preview && <img src={preview} alt="Selected photo" className="mx-auto max-h-64 rounded-xl object-contain" />}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Pose</span>
        <div className="flex flex-wrap gap-1.5">
          {[...POSES, "other"].map((p) => (
            <button key={p} type="button" onClick={() => setPose(p)} aria-pressed={pose === p}
              className={cn("rounded-xl border px-3 py-1.5 text-sm font-semibold capitalize transition-colors", pose === p ? "border-peach/70 bg-peach/15 text-peach" : "border-line text-muted hover:text-ink")}>
              {p}
            </button>
          ))}
        </div>
        {pose === "other" && <Input className="mt-2" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. flexed front" aria-label="Pose name" />}
      </div>
      <Field label="Date"><Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
      <Field label="Note" hint="optional"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
      <StoredLocallyNote />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save photo"}</Button>
      </div>
    </form>
  );
}

function CompareView({ photos }: { photos: ProgressPhoto[] }) {
  const sorted = React.useMemo(() => [...photos].sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1)), [photos]);
  const [aId, setAId] = React.useState(sorted[0].id);
  const [bId, setBId] = React.useState(() => {
    const last = sorted[sorted.length - 1];
    const samePose = [...sorted].reverse().find((p) => p.pose === sorted[0].pose && p.id !== sorted[0].id);
    return (samePose ?? last).id;
  });
  const [pos, setPos] = React.useState(50);
  const a = sorted.find((p) => p.id === aId) ?? sorted[0];
  const b = sorted.find((p) => p.id === bId) ?? sorted[sorted.length - 1];
  const label = (p: ProgressPhoto) => `${formatDateKey(p.dateKey, { day: "numeric", month: "short", year: "numeric" })} · ${p.pose}`;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Before (left)">
          <NativeSelect value={a.id} onChange={(e) => setAId(e.target.value)}>{sorted.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}</NativeSelect>
        </Field>
        <Field label="After (right)">
          <NativeSelect value={b.id} onChange={(e) => setBId(e.target.value)}>{sorted.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}</NativeSelect>
        </Field>
      </div>
      {a.pose !== b.pose && <p className="text-xs text-warn">These photos have different poses ({a.pose} vs {b.pose}).</p>}
      <div className="relative mx-auto aspect-[3/4] max-h-[60dvh] w-full max-w-md select-none overflow-hidden rounded-2xl border border-line bg-bg">
        <img src={photoUrl(b)} alt={`After: ${label(b)}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        <img src={photoUrl(a)} alt={`Before: ${label(a)}`} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} draggable={false} />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-peach shadow-[0_0_12px_rgba(0,0,0,0.6)]" style={{ left: `${pos}%` }} />
        <Badge className="absolute left-2 top-2 bg-black/60">{formatDateKey(a.dateKey, { day: "numeric", month: "short", year: "2-digit" })}</Badge>
        <Badge className="absolute right-2 top-2 bg-black/60">{formatDateKey(b.dateKey, { day: "numeric", month: "short", year: "2-digit" })}</Badge>
        <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Comparison slider" className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Comparison position" className="w-full accent-[var(--peach)]" />
    </div>
  );
}
