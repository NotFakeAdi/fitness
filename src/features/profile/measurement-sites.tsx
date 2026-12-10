"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, Plus, Ruler, X } from "lucide-react";
import { Button, Input, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { saveSettings } from "./save";
import { useMeasurementCounts } from "./hooks";

const norm = (v: string) => v.trim().replace(/\s+/g, " ");

function move(list: string[], from: number, to: number) {
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** Add, remove and reorder the body measurement sites. Past entries are never touched. */
export function MeasurementSitesEditor({ sites }: { sites: string[] }) {
  const counts = useMeasurementCounts();
  const [draft, setDraft] = React.useState("");
  const name = norm(draft);
  const duplicate = name !== "" && sites.some((s) => s.toLowerCase() === name.toLowerCase());

  const add = () => {
    if (!name || duplicate) return;
    saveSettings((s) =>
      s.measurementSites.some((x) => x.toLowerCase() === name.toLowerCase()) ? {} : { measurementSites: [...s.measurementSites, name] },
    );
    setDraft("");
  };

  const remove = (site: string) => {
    const index = sites.indexOf(site);
    saveSettings((s) => ({ measurementSites: s.measurementSites.filter((x) => x !== site) }));
    const n = counts?.[site.toLowerCase()] ?? 0;
    toast.info(`Removed "${site}"`, {
      body: n > 0 ? `Your ${n} past ${n === 1 ? "entry is" : "entries are"} kept.` : undefined,
      action: {
        label: "Undo",
        onClick: () =>
          saveSettings((s) => {
            if (s.measurementSites.includes(site)) return {};
            const next = [...s.measurementSites];
            next.splice(Math.min(index, next.length), 0, site);
            return { measurementSites: next };
          }),
      },
    });
  };

  const shift = (site: string, dir: -1 | 1) =>
    saveSettings((s) => {
      const i = s.measurementSites.indexOf(site);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.measurementSites.length) return {};
      return { measurementSites: move(s.measurementSites, i, j) };
    });

  const iconBtn =
    "grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-ink disabled:pointer-events-none disabled:opacity-25";

  return (
    <div>
      {sites.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">No sites. Add the places you measure below.</p>
      ) : (
        <ol className="space-y-1.5" aria-label="Measurement sites, in display order">
          <AnimatePresence initial={false}>
            {sites.map((site, i) => {
              const n = counts?.[site.toLowerCase()] ?? 0;
              return (
                <motion.li
                  key={site}
                  layout
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  className="flex items-center gap-2 rounded-xl border border-line/60 bg-bg/40 py-1 pl-3 pr-1"
                >
                  <Ruler className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium capitalize text-ink">{site}</span>
                  {n > 0 && <span className="tnum hidden shrink-0 text-xs text-muted min-[400px]:inline">{n} logged</span>}
                  <div className="flex shrink-0 items-center">
                    <button type="button" className={iconBtn} disabled={i === 0} onClick={() => shift(site, -1)} aria-label={`Move ${site} up`}>
                      <ArrowUp className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" className={iconBtn} disabled={i === sites.length - 1} onClick={() => shift(site, 1)} aria-label={`Move ${site} down`}>
                      <ArrowDown className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" className={cn(iconBtn, "hover:text-bad")} onClick={() => remove(site)} aria-label={`Remove ${site}`}>
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      )}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => { e.preventDefault(); add(); }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a site, e.g. hips"
          aria-label="New measurement site"
          maxLength={40}
          aria-invalid={duplicate}
        />
        <Button type="submit" variant="secondary" className="h-11 shrink-0" disabled={!name || duplicate}>
          <Plus className="h-4 w-4" aria-hidden />
          Add
        </Button>
      </form>
      {duplicate && <p className="mt-1.5 text-xs text-warn">&ldquo;{name}&rdquo; is already in the list.</p>}
      <p className="mt-2 text-xs text-muted">The order here is the order sites are listed in. Removing a site never deletes past measurements.</p>
    </div>
  );
}
