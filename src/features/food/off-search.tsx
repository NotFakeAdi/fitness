"use client";
import * as React from "react";
import { Globe, Pencil } from "lucide-react";
import { fmtNum } from "@/lib/units";
import { servingText } from "@/lib/food/units";
import { isOnline, offToFoodFields, searchProducts, type OffProduct } from "@/lib/food/open-food-facts";

/** navigator.onLine as React state (true on the server). */
export function useOnline(): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
    },
    () => isOnline(),
    () => true,
  );
}

export type OffSearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; products: OffProduct[] }
  | { status: "offline" }
  | { status: "error" };

// Results per query for this page session (OFF asks clients to keep search traffic low).
const cache = new Map<string, OffProduct[]>();
const CACHE_MAX = 40;
const DEBOUNCE_MS = 650;
export const OFF_MIN_CHARS = 3;

/**
 * Debounced Open Food Facts text search. Stale requests are aborted; results are cached
 * per query. Offline or a failed request quietly reports "offline" (local foods only).
 */
export function useOffSearch(query: string, enabled: boolean): OffSearchState {
  const key = query.trim().toLowerCase().replace(/\s+/g, " ");
  const active = enabled && key.length >= OFF_MIN_CHARS;
  const online = useOnline();
  const cached = active ? cache.get(key) : undefined;
  const [res, setRes] = React.useState<{ key: string; state: OffSearchState } | null>(null);

  React.useEffect(() => {
    if (!active || cached || !online) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      searchProducts(key, { signal: ctrl.signal })
        .then((r) => {
          if (ctrl.signal.aborted) return;
          if (r.status === "ok") {
            cache.set(key, r.products);
            if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
            setRes({ key, state: { status: "ok", products: r.products } });
          } else setRes({ key, state: { status: r.status } });
        })
        .catch(() => { /* aborted: a newer query owns the state */ });
    }, DEBOUNCE_MS);
    return () => { window.clearTimeout(t); ctrl.abort(); };
  }, [key, active, cached, online]);

  if (!active) return { status: "idle" };
  if (cached) return { status: "ok", products: cached };
  if (!online) return { status: "offline" };
  if (res?.key === key) return res.state;
  return { status: "loading" };
}

/** Small "Open Food Facts" label for imported results. */
export function OffBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border border-info/30 bg-info/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-info ${className}`}>
      <Globe className="h-3 w-3" /> Open Food Facts
    </span>
  );
}

/** One remote result. Tap = save locally and log; pencil = review in the food form first. */
export function OffRow({ product, onPick, onReview, busy }: {
  product: OffProduct;
  onPick: (p: OffProduct) => void;
  onReview: (p: OffProduct) => void;
  busy?: boolean;
}) {
  const f = offToFoodFields(product);
  return (
    <li className="group flex items-center gap-1 rounded-xl transition-colors hover:bg-white/[0.04]">
      <button type="button" disabled={busy} onClick={() => onPick(product)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2.5 text-left disabled:opacity-60">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">{product.name}</div>
          <div className="truncate text-xs text-muted">
            {product.brand && <>{product.brand} · </>}
            {product.quantityLabel && <>{product.quantityLabel} pack · </>}
            per {servingText(f)}
            {f.nutrients.protein === null && f.nutrients.carbs === null && f.nutrients.fat === null && <> · macros unknown</>}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={`tnum text-sm font-semibold ${f.nutrients.calories === null ? "text-muted/60" : "text-ink"}`}>{fmtNum(f.nutrients.calories, 0)}</div>
          <div className="text-[10px] uppercase tracking-wide text-muted">kcal</div>
        </div>
      </button>
      <button
        type="button"
        aria-label={`Review ${product.name} before saving`}
        disabled={busy}
        onClick={() => onReview(product)}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink"
      >
        <Pencil className="h-4 w-4" />
      </button>
    </li>
  );
}
