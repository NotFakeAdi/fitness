"use client";
import * as React from "react";
import { Camera, ImageUp, Loader2, Plus, ScanBarcode, WifiOff } from "lucide-react";
import { Button, Segmented, Sheet } from "@/components/ui";
import type { Food } from "@/lib/types";
import { fmtQty, servingText, unitLabel } from "@/lib/food/units";
import {
  canUseServing, localFoodForBarcode, lookupBarcode, offToFoodFields, validateBarcode,
  type OffBasis, type OffProduct,
} from "@/lib/food/open-food-facts";
import { MacroGrid } from "./parts";
import { OffBadge } from "./off-search";
import { useOpenReset } from "./log-food-sheet";

// ------------------------------------------------------------------ BarcodeDetector (not in lib.dom yet)

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(src: ImageBitmapSource): Promise<DetectedBarcode[]> }
interface BarcodeDetectorCtor {
  new (o?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const RETAIL_FORMATS = ["ean_13", "ean_8", "upc_a"];

/** A detector for retail barcodes, or null when this browser can't read them. */
async function makeDetector(): Promise<BarcodeDetectorLike | null> {
  const Ctor = typeof window === "undefined" ? undefined : (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  let formats = RETAIL_FORMATS;
  try {
    const supported = await Ctor.getSupportedFormats?.();
    if (supported) formats = RETAIL_FORMATS.filter((f) => supported.includes(f));
  } catch { /* keep defaults */ }
  if (formats.length === 0) return null;
  try { return new Ctor({ formats }); } catch { return null; }
}

const firstValid = (codes: DetectedBarcode[]) => codes.map((c) => c.rawValue).find((c) => validateBarcode(c).ok) ?? null;

const stopStream = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

type CamState = "starting" | "live" | "unsupported" | "denied" | "error" | "paused";

/**
 * Rear camera + BarcodeDetector. Tracks are stopped on unmount, when the page is hidden,
 * and through `stopRef` (the sheet calls it the moment it closes).
 */
function CameraView({ onDetect, stopRef }: { onDetect: (code: string) => void; stopRef: React.RefObject<(() => void) | null> }) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [cam, setCam] = React.useState<CamState>("starting");
  const [hasDetector, setHasDetector] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [photoMsg, setPhotoMsg] = React.useState<string | null>(null);
  const onDetectRef = React.useRef(onDetect);
  React.useEffect(() => { onDetectRef.current = onDetect; });

  React.useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stopStream(stream);
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    stopRef.current = stop;
    const onHide = () => { if (document.hidden && !stopped) { stop(); setCam("paused"); } };
    document.addEventListener("visibilitychange", onHide);

    void (async () => {
      const detector = await makeDetector();
      if (stopped) return;
      setHasDetector(!!detector);
      if (!detector || !navigator.mediaDevices?.getUserMedia) { setCam("unsupported"); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        if (!stopped) setCam((e as { name?: string })?.name === "NotAllowedError" ? "denied" : "error");
        return;
      }
      const v = videoRef.current;
      if (stopped || !v) { stopStream(stream); return; }
      v.srcObject = stream;
      try { await v.play(); } catch { /* autoplay muted; frames still arrive */ }
      if (stopped) return;
      setCam("live");
      const tick = async () => {
        if (stopped) return;
        try {
          if (v.readyState >= 2) {
            const hit = firstValid(await detector.detect(v));
            if (hit && !stopped) { stop(); onDetectRef.current(hit); return; }
          }
        } catch { /* a bad frame; keep going */ }
        if (!stopped) timer = window.setTimeout(tick, 180);
      };
      void tick();
    })();

    return () => {
      document.removeEventListener("visibilitychange", onHide);
      stop();
      if (stopRef.current === stop) stopRef.current = null;
    };
  }, [attempt, stopRef]);

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoMsg(null);
    const detector = await makeDetector();
    if (!detector) { setPhotoMsg("This browser can't read barcodes from photos. Type the number instead."); return; }
    try {
      const bmp = await createImageBitmap(file);
      const hit = firstValid(await detector.detect(bmp));
      bmp.close?.();
      if (hit) onDetectRef.current(hit);
      else setPhotoMsg("No barcode found in that photo. Try closer, flat and in focus, or type the number.");
    } catch {
      setPhotoMsg("Couldn't read that photo. Type the number instead.");
    }
  };

  const message: Record<Exclude<CamState, "live" | "starting">, string> = {
    unsupported: "Live scanning isn't available in this browser. Type the digits printed under the barcode.",
    denied: "Camera access was blocked. Allow it in the browser settings, or type the number below.",
    error: "The camera couldn't start. Type the number below instead.",
    paused: "Camera paused.",
  };

  return (
    <div className="space-y-2">
      {cam !== "unsupported" && (
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} muted playsInline autoPlay className="h-full w-full object-cover" aria-label="Camera preview" />
          {cam === "live" && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
              <div className="relative h-[38%] w-[78%] rounded-xl border-2 border-peach/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]">
                <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-rose/90" />
              </div>
            </div>
          )}
          {cam !== "live" && (
            <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/80">
              {cam === "starting" ? (
                <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Starting camera…</span>
              ) : (
                <div className="space-y-3">
                  <p>{message[cam]}</p>
                  {(cam === "paused" || cam === "error") && (
                    <Button size="sm" variant="secondary" onClick={() => { setCam("starting"); setAttempt((a) => a + 1); }}>
                      <Camera className="h-4 w-4" /> {cam === "paused" ? "Resume camera" : "Try again"}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {cam === "live" && <p className="text-center text-xs text-muted">Hold the barcode inside the frame.</p>}
      {cam === "unsupported" && (
        <p className="rounded-xl border border-line bg-bg/50 px-3 py-2.5 text-sm text-muted">{message.unsupported}</p>
      )}
      {hasDetector && (
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-sm text-muted transition-colors hover:border-muted hover:text-ink">
          <ImageUp className="h-4 w-4" /> Use a photo of the barcode
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {photoMsg && <p className="text-xs text-warn" role="status">{photoMsg}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ sheet

type Result =
  | { n: number; kind: "found"; product: OffProduct }
  | { n: number; kind: "not_found"; code: string }
  | { n: number; kind: "offline" }
  | { n: number; kind: "error"; reason: string }
  | { n: number; kind: "local" };

/**
 * Scan or type a barcode. A food already saved from that barcode is used straight away
 * (offline too); otherwise Open Food Facts is asked and the product is shown for review.
 */
export function BarcodeSheet({ open, onOpenChange, initialCode, onFood, onImport, onReview, onCreate }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Start by looking this code up (e.g. digits typed in the search box). */
  initialCode?: string | null;
  /** A food already saved from this barcode: log it. */
  onFood: (f: Food) => Promise<void> | void;
  /** Save the product as a local food (deduped) and log it. */
  onImport: (p: OffProduct, basis: OffBasis) => Promise<void>;
  /** Open the food form prefilled with this product. */
  onReview: (p: OffProduct, basis: OffBasis) => void;
  onCreate?: () => void;
}) {
  const [req, setReq] = useOpenReset<{ code: string; n: number } | null>(open, () => {
    const v = initialCode ? validateBarcode(initialCode) : null;
    return v?.ok ? { code: v.code, n: 1 } : null;
  });
  const [typed, setTyped] = useOpenReset(open, () => initialCode ?? "");
  const [typedErr, setTypedErr] = useOpenReset<string | null>(open, () => {
    const v = initialCode ? validateBarcode(initialCode) : null;
    return v && !v.ok ? v.reason : null;
  });
  const [result, setResult] = useOpenReset<Result | null>(open, () => null);
  const [basis, setBasis] = React.useState<OffBasis | null>(null);
  const [busy, setBusy] = React.useState(false);
  const stopRef = React.useRef<(() => void) | null>(null);
  const onFoodRef = React.useRef(onFood);
  React.useEffect(() => { onFoodRef.current = onFood; });

  React.useEffect(() => {
    if (!open || !req) return;
    const ctrl = new AbortController();
    void (async () => {
      const local = await localFoodForBarcode(req.code);
      if (ctrl.signal.aborted) return;
      if (local) {
        setResult({ n: req.n, kind: "local" });
        await onFoodRef.current(local);
        return;
      }
      try {
        const r = await lookupBarcode(req.code, { signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        if (r.status === "found") { setBasis(null); setResult({ n: req.n, kind: "found", product: r.product }); }
        else if (r.status === "not_found") setResult({ n: req.n, kind: "not_found", code: r.code });
        else if (r.status === "offline") setResult({ n: req.n, kind: "offline" });
        else setResult({ n: req.n, kind: "error", reason: r.reason });
      } catch { /* aborted */ }
    })();
    return () => ctrl.abort();
  }, [open, req, setResult]);

  const close = (v: boolean) => {
    if (!v) stopRef.current?.();
    onOpenChange(v);
  };

  const submitCode = (raw: string) => {
    const v = validateBarcode(raw);
    if (!v.ok) { setTypedErr(v.reason); return; }
    setTypedErr(null);
    stopRef.current?.();
    setReq((r) => ({ code: v.code, n: (r?.n ?? 0) + 1 }));
  };
  const scanAgain = () => { setReq(null); setTyped(""); setTypedErr(null); };

  const current = req && result?.n === req.n ? result : null;
  const phase = !req ? "scan" : current ? current.kind : "loading";
  const product = current?.kind === "found" ? current.product : null;
  const useBasis: OffBasis = basis ?? (product && canUseServing(product) ? "serving" : "100");
  const fields = product ? offToFoodFields(product, useBasis) : null;

  const logIt = async () => {
    if (!product || busy) return;
    setBusy(true);
    try {
      await onImport(product, useBasis);
    } finally {
      setBusy(false);
    }
  };

  const manual = (
    <form
      onSubmit={(e) => { e.preventDefault(); submitCode(typed); }}
      className="space-y-1.5"
    >
      <label className="text-xs font-medium text-muted" htmlFor="barcode-manual">Or type the barcode</label>
      <div className="flex gap-2">
        <input
          id="barcode-manual"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="e.g. 3017620422003"
          value={typed}
          maxLength={18}
          onChange={(e) => { setTyped(e.target.value.replace(/[^\d\s-]/g, "")); setTypedErr(null); }}
          className="tnum h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg/60 px-3 text-ink outline-none transition-colors placeholder:text-muted/60 focus:border-peach/70 focus:bg-bg"
        />
        <Button type="submit" variant="secondary" className="h-11" disabled={!typed.trim()}>Look up</Button>
      </div>
      {typedErr && <p className="text-xs text-bad" role="alert">{typedErr}</p>}
    </form>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      title={product ? product.name : "Scan a barcode"}
      description={product ? (
        <span className="flex flex-wrap items-center gap-1.5">
          {product.brand && <span>{product.brand} ·</span>}
          {product.quantityLabel && <span>{product.quantityLabel} ·</span>}
          <span className="tnum">{product.code}</span>
          <OffBadge />
        </span>
      ) : "Barcodes are looked up on Open Food Facts, a free open database."}
      footer={product ? (
        <>
          <Button variant="ghost" className="mr-auto" onClick={scanAgain}><ScanBarcode className="h-4 w-4" /> Scan another</Button>
          <Button variant="outline" onClick={() => onReview(product, useBasis)}>Review &amp; edit</Button>
          <Button onClick={() => void logIt()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Log</Button>
        </>
      ) : undefined}
    >
      {phase === "scan" && (
        <div className="space-y-4">
          {open && <CameraView onDetect={submitCode} stopRef={stopRef} />}
          {manual}
        </div>
      )}

      {(phase === "loading" || phase === "local") && (
        <div className="grid place-items-center gap-2 py-10 text-sm text-muted" role="status">
          <Loader2 className="h-5 w-5 animate-spin" />
          {phase === "local" ? "Found in your foods" : `Looking up ${req?.code}…`}
        </div>
      )}

      {product && fields && (
        <div className="space-y-4">
          {product.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" className="mx-auto h-24 w-auto rounded-xl bg-white object-contain p-1" referrerPolicy="no-referrer" />
          )}
          {canUseServing(product) && product.per100 && product.serving && (
            <Segmented<OffBasis>
              size="sm"
              className="w-full"
              value={useBasis}
              onChange={setBasis}
              options={[
                { value: "serving", label: `Per serving (${fmtQty(product.serving.qty)} ${unitLabel(product.serving.unit, product.serving.qty)})` },
                { value: "100", label: `Per 100 ${product.baseUnit}` },
              ]}
            />
          )}
          <div>
            <div className="mb-1.5 text-xs text-muted">Per {servingText(fields)}</div>
            <MacroGrid n={fields.nutrients} />
          </div>
          {[fields.nutrients.calories, fields.nutrients.protein, fields.nutrients.carbs, fields.nutrients.fat, fields.nutrients.fiber].some((v) => v === null) && (
            <p className="text-xs text-muted">– means Open Food Facts doesn&apos;t list it. It stays unknown (not 0) unless you fill it in with Review &amp; edit.</p>
          )}
          <p className="text-xs text-muted">Saved to your foods when you log it, so next time it works offline.</p>
        </div>
      )}

      {phase === "not_found" && current?.kind === "not_found" && (
        <div className="space-y-4 py-2">
          <p className="text-sm text-ink">No product with barcode <span className="tnum font-semibold">{current.code}</span> on Open Food Facts.</p>
          <div className="flex flex-wrap gap-2">
            {onCreate && <Button size="sm" onClick={onCreate}><Plus className="h-4 w-4" /> Create it yourself</Button>}
            <Button size="sm" variant="outline" onClick={scanAgain}><ScanBarcode className="h-4 w-4" /> Scan again</Button>
          </div>
        </div>
      )}

      {phase === "offline" && (
        <div className="space-y-4 py-2">
          <p className="flex items-start gap-2 text-sm text-muted"><WifiOff className="mt-0.5 h-4 w-4 shrink-0" /> You&apos;re offline. New barcodes need a connection; foods you&apos;ve saved still work.</p>
          <Button size="sm" variant="outline" onClick={() => req && setReq({ code: req.code, n: req.n + 1 })}>Try again</Button>
        </div>
      )}

      {phase === "error" && current?.kind === "error" && (
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted">{current.reason}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => req && setReq({ code: req.code, n: req.n + 1 })}>Try again</Button>
            <Button size="sm" variant="ghost" onClick={scanAgain}>Back</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
