"use client";
/**
 * App-wide lifecycle, rendered once by the shell:
 *  - registers the service worker (production, or dev with NEXT_PUBLIC_ENABLE_SW_DEV=1)
 *    and offers "Update available — Reload" when a new version is waiting,
 *  - starts the sync runtime,
 *  - last-chance sync on pagehide / beforeunload,
 *  - asks once for persistent storage so the browser does not evict the data.
 */
import * as React from "react";
import { toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { flushOnUnload, startSync } from "@/lib/sync";
import { META } from "@/lib/sync/meta";
import { requestPersistentStorage } from "@/lib/backup/files";

const IS_PROD = process.env.NODE_ENV === "production";
const SW_ENABLED = IS_PROD || process.env.NEXT_PUBLIC_ENABLE_SW_DEV === "1";

async function registerServiceWorker(): Promise<(() => void) | void> {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;

  if (!SW_ENABLED) {
    // A worker left over from a production run on this origin would break dev HMR.
    const regs = await sw.getRegistrations();
    await Promise.all(regs.filter((r) => r.active?.scriptURL.includes("/sw.js")).map((r) => r.unregister()));
    return;
  }

  let updateRequested = false;
  const onControllerChange = () => {
    // Only reload when the user asked for the update (not on the very first install).
    if (updateRequested) window.location.reload();
  };
  sw.addEventListener("controllerchange", onControllerChange);

  const reg = await sw.register(IS_PROD ? "/sw.js" : "/sw.js?dev=1", { scope: "/", updateViaCache: "none" });

  let prompted = false;
  const prompt = (worker: ServiceWorker) => {
    if (prompted) return;
    prompted = true;
    toast.info("Update available", {
      body: "A new version of Dusk is ready.",
      duration: 10 * 60_000,
      action: {
        label: "Reload",
        onClick: () => {
          updateRequested = true;
          worker.postMessage({ type: "SKIP_WAITING" });
        },
      },
    });
  };

  if (reg.waiting && sw.controller) prompt(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w?.addEventListener("statechange", () => {
      if (w.state === "installed" && sw.controller) prompt(w);
    });
  });

  const onVisible = () => {
    if (document.visibilityState === "visible") reg.update().catch(() => {});
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    sw.removeEventListener("controllerchange", onControllerChange);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

async function requestPersistOnce() {
  const db = getDb();
  if (await db.meta.get(META.persistRequested)) return;
  const result = await requestPersistentStorage();
  await db.meta.put({ key: META.persistRequested, value: { at: new Date().toISOString(), result } });
}

export function RegisterServiceWorker() {
  React.useEffect(() => {
    startSync();
    requestPersistOnce().catch(() => {});
  }, []);

  React.useEffect(() => {
    const onLeave = () => flushOnUnload();
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);

  React.useEffect(() => {
    let cleanup: (() => void) | void;
    let cancelled = false;
    registerServiceWorker()
      .then((c) => {
        if (cancelled) c?.();
        else cleanup = c;
      })
      .catch(() => {
        // Registration failure only costs offline caching; the app still works.
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return null;
}
