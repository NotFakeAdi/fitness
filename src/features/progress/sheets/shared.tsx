"use client";
/** Small pieces shared by the progress log sheets. */
import * as React from "react";
import { Trash2 } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ } from "@/lib/time";
import type { DateKey } from "@/lib/types";

export const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export function useTz() {
  const s = useSettings();
  return s?.timezone ?? DEFAULT_TZ;
}

/**
 * Saving flag plus a synchronous lock: `lock.current` is set the moment saving starts,
 * so a fast double tap can't submit twice before React re-renders the disabled button.
 */
export function useSaving() {
  const lock = React.useRef(false);
  const [saving, setState] = React.useState(false);
  const setSaving = React.useCallback((v: boolean) => { lock.current = v; setState(v); }, []);
  return [saving, setSaving, lock] as const;
}

/**
 * `autoFocus` alone loses to the dialog focus trap when a sheet opens on top of another
 * (e.g. from the calendar day drawer): the trap then focuses the Close button. Attach the
 * returned ref to the form; once the trap has settled, `selector` inside it gets focus.
 */
export function useRefocus<T extends HTMLElement>(selector: string, enabled = true) {
  const ref = React.useRef<T>(null);
  React.useEffect(() => {
    if (!enabled) return;
    const id = window.setTimeout(() => {
      const root = ref.current;
      const el = root?.querySelector<HTMLElement>(selector);
      if (el && root && !root.contains(document.activeElement)) el.focus();
    }, 50);
    return () => window.clearTimeout(id);
  }, [selector, enabled]);
  return ref;
}

export function FormActions({ onCancel, onDelete, saving, disabled, saveLabel = "Save" }: { onCancel: () => void; onDelete?: () => void; saving?: boolean; disabled?: boolean; saveLabel?: string }) {
  return (
    <div className="sticky -bottom-5 -mx-5 -mb-5 mt-5 flex flex-wrap items-center gap-2 border-t border-line bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {onDelete && (
        <Button variant="danger" size="md" onClick={onDelete} aria-label="Delete">
          <Trash2 className="h-4 w-4" /> Delete
        </Button>
      )}
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={disabled || saving}>{saving ? "Saving…" : saveLabel}</Button>
      </div>
    </div>
  );
}

export function ErrorText({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-1.5 text-xs font-medium text-bad" role="alert">{children}</p>;
}

export function DateTimeFields({ date, time, onDate, onTime, today, timeOptional }: { date: DateKey; time: string; onDate: (v: DateKey) => void; onTime: (v: string) => void; today: DateKey; timeOptional?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Date">
        <Input type="date" value={date} max={today} onChange={(e) => e.target.value && onDate(e.target.value)} required />
      </Field>
      <Field label="Time" hint={timeOptional ? "optional" : undefined}>
        <Input type="time" value={time} onChange={(e) => onTime(e.target.value)} required={!timeOptional} />
      </Field>
    </div>
  );
}
