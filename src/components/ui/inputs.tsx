"use client";
import * as React from "react";
import { Switch as RSwitch } from "radix-ui";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export const inputClass =
  "h-11 w-full rounded-xl border border-line bg-bg/60 px-3 text-ink placeholder:text-muted/60 outline-none transition-colors focus:border-peach/70 focus:bg-bg";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(inputClass, className)} {...p} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(inputClass, "h-auto min-h-20 py-2", className)} {...p} />;
});

export function Label({ children, hint, className }: { children: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <span className={cn("mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-muted", className)}>
      <span>{children}</span>
      {hint && <span className="text-muted/70">{hint}</span>}
    </span>
  );
}

export function Field({ label, hint, children, className }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <Label hint={hint}>{label}</Label>
      {children}
    </label>
  );
}

const show = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

/**
 * Decimal-friendly number input. Keeps the raw text while typing ("2.", "0.5"),
 * reports a number or null (empty). Never coerces empty to 0.
 */
export function NumberInput({
  value, onValue, className, decimals = true, placeholder, ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValue: (v: number | null) => void;
  decimals?: boolean;
}) {
  const [text, setText] = React.useState(show(value));
  // The last value seen, from props or emitted by typing here. When the prop
  // changes to something else, the text follows it, unless the text already
  // means that number (so "2." stays "2." when the parent echoes 2).
  // Adjusted during render rather than in an effect, so there is no extra pass.
  const [last, setLast] = React.useState(value);
  if (!Object.is(value, last)) {
    setLast(value);
    const parsed = text === "" ? null : Number(text.replace(",", "."));
    if (parsed !== value) setText(show(value));
  }
  return (
    <input
      inputMode={decimals ? "decimal" : "numeric"}
      type="text"
      autoComplete="off"
      placeholder={placeholder}
      className={cn(inputClass, "tnum", className)}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(",", ".");
        if (raw !== "" && !(decimals ? /^\d*\.?\d*$/ : /^\d*$/).test(raw)) return;
        setText(raw);
        const n = raw === "" || raw === "." ? null : Number(raw);
        setLast(n);
        onValue(n === null || Number.isNaN(n) ? null : n);
      }}
      {...rest}
    />
  );
}

export function NativeSelect({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(inputClass, "appearance-none pr-9", className)} {...p}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

export function Switch({ checked, onCheckedChange, label, id }: { checked: boolean; onCheckedChange: (v: boolean) => void; label?: string; id?: string }) {
  return (
    <RSwitch.Root
      id={id}
      aria-label={label}
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="relative h-6 w-11 shrink-0 rounded-full border border-line bg-bg transition-colors before:absolute before:-inset-y-2.5 before:-inset-x-1 before:content-[''] data-[state=checked]:border-rose data-[state=checked]:bg-rose"
    >
      <RSwitch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-ivory shadow transition-transform data-[state=checked]:translate-x-[1.3rem]" />
    </RSwitch.Root>
  );
}
