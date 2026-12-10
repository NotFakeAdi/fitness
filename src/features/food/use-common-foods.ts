"use client";
import * as React from "react";

type CommonFoodsModule = typeof import("@/lib/food/common-foods");

let loaded: CommonFoodsModule | null = null;
let pending: Promise<CommonFoodsModule> | null = null;

/** The bundled common-food library, loaded on first use (kept out of the initial bundle). */
export function useCommonFoods(enabled = true): CommonFoodsModule | null {
  const [mod, setMod] = React.useState<CommonFoodsModule | null>(loaded);
  React.useEffect(() => {
    if (!enabled || mod) return;
    let live = true;
    pending ??= import("@/lib/food/common-foods").then((m) => (loaded = m));
    pending.then((m) => { if (live) setMod(m); }, () => { pending = null; });
    return () => { live = false; };
  }, [enabled, mod]);
  return mod;
}
