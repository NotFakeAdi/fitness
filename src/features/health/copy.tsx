"use client";
import * as React from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "@/components/ui";
import { cn } from "@/lib/cn";

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older iOS / insecure context: fall back to a hidden textarea.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ value, label = "Copy", className, disabled }: { value: string; label?: string; className?: string; disabled?: boolean }) {
  const [done, setDone] = React.useState(false);
  React.useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      onClick={async () => {
        if (await writeClipboard(value)) setDone(true);
        else toast.error("Could not copy. Select the text and copy it instead.");
      }}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink transition-colors hover:border-muted hover:bg-white/5 disabled:pointer-events-none disabled:opacity-45 pointer-coarse:h-10",
        done && "border-good/40 text-good",
        className,
      )}
    >
      {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}

/** A labelled, selectable value with a copy button. */
export function CopyField({ label, value, display, disabled }: { label: string; value: string; display?: string; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-muted">{label}</p>
        <p className="truncate font-mono text-[12px] text-ink select-all" title={display ?? value}>{display ?? value}</p>
      </div>
      <CopyButton value={value} label={`Copy ${label}`} disabled={disabled} />
    </div>
  );
}
