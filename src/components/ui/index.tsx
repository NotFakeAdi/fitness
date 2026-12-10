"use client";
/**
 * Shared UI primitives (Violet Dusk). Import from "@/components/ui".
 * Keep feature code on these so the whole app looks and moves the same.
 */
import * as React from "react";
import { Dialog, Tabs as RTabs, DropdownMenu, Tooltip as RTooltip, Switch as RSwitch } from "radix-ui";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/cn";

// ------------------------------------------------------------------ Button

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "xl" | "icon";

const btnBase =
  "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background,color,transform,box-shadow] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";
const btnVariant: Record<ButtonVariant, string> = {
  primary: "bg-peach text-bg hover:bg-[#fbe6d1] shadow-[0_8px_24px_-12px_rgba(246,219,192,0.55)]",
  secondary: "bg-elevated text-ink hover:bg-[#45344e] border border-line",
  ghost: "text-muted hover:text-ink hover:bg-white/5",
  danger: "bg-bad/15 text-bad hover:bg-bad/25 border border-bad/30",
  outline: "border border-line text-ink hover:border-muted hover:bg-white/5",
};
const btnSize: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm pointer-coarse:h-10",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
  xl: "h-14 px-6 text-base",
  icon: "h-10 w-10",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn(btnBase, btnVariant[variant], btnSize[size], className)} {...props} />;
});

export const buttonClass = (variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) =>
  cn(btnBase, btnVariant[variant], btnSize[size], className);

// ------------------------------------------------------------------ Card

export function Card({ className, interactive, ...props }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-line/70 bg-surface/90 p-4 shadow-[var(--shadow-card)] sm:p-5",
        interactive && "transition-colors hover:border-muted/50 hover:bg-elevated/80",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, children, action }: { className?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h3 className="text-sm font-semibold uppercase tracking-[0.08em] text-muted">{children}</h3>
      {/* Text-link actions ("All", "Details") get a 40px tall hit area without changing the layout. */}
      {action && <div className="contents [&>a]:-my-3 [&>a]:py-3">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Page header

/** Phones: three or more header links become an even row of icon-over-label tiles instead of wrapping 2 + 1. */
const headerTiles =
  "max-[480px]:grid max-[480px]:w-full max-[480px]:grid-cols-3 max-[480px]:[&>*]:h-auto max-[480px]:[&>*]:min-h-14 max-[480px]:[&>*]:flex-col max-[480px]:[&>*]:gap-1 max-[480px]:[&>*]:px-2 max-[480px]:[&>*]:py-2 max-[480px]:[&>*]:text-xs";

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  const count = React.isValidElement<{ children?: React.ReactNode }>(actions) && actions.type === React.Fragment ? React.Children.count(actions.props.children) : 1;
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className={cn("flex flex-wrap items-center gap-2", count >= 3 && headerTiles)}>{actions}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Inputs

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
  const [text, setText] = React.useState(value === null || value === undefined ? "" : String(value));
  const last = React.useRef(value);
  React.useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      const parsed = text === "" ? null : Number(text.replace(",", "."));
      if (parsed !== value) setText(value === null || value === undefined ? "" : String(value));
    }
  }, [value, text]);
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
        last.current = n;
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

// ------------------------------------------------------------------ Segmented control

export function Segmented<T extends string>({
  value, onChange, options, className, size = "md",
}: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: "sm" | "md" }) {
  const id = React.useId();
  return (
    <div role="tablist" className={cn("inline-flex rounded-xl border border-line bg-bg/60 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative flex-1 whitespace-nowrap rounded-lg font-semibold transition-colors",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
            "pointer-coarse:min-h-10",
            value === o.value ? "text-bg" : "text-muted hover:text-ink",
          )}
        >
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-peach" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Tabs (radix, animated indicator)

export function Tabs({ value, onValueChange, tabs, children, className }: {
  value: string; onValueChange: (v: string) => void; tabs: { value: string; label: React.ReactNode }[]; children: React.ReactNode; className?: string;
}) {
  const id = React.useId();
  return (
    <RTabs.Root value={value} onValueChange={onValueChange} className={className}>
      <RTabs.List className="mb-5 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
        {tabs.map((t) => (
          <RTabs.Trigger key={t.value} value={t.value} className="relative shrink-0 px-3 pb-2.5 pt-1 text-sm font-semibold text-muted transition-colors hover:text-ink data-[state=active]:text-ink">
            {t.label}
            {value === t.value && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-peach" />}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {children}
    </RTabs.Root>
  );
}
export const TabPanel = ({ value, children }: { value: string; children: React.ReactNode }) => (
  <RTabs.Content value={value} className="outline-none">
    <FadeIn>{children}</FadeIn>
  </RTabs.Content>
);

// ------------------------------------------------------------------ Sheet / modal

/** Bottom sheet on mobile, centred dialog on desktop. */
export function Sheet({ open, onOpenChange, title, description, children, footer, wide }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode;
  children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={description ? undefined : undefined}>
              <motion.div
                className={cn(
                  "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border border-line bg-surface shadow-2xl outline-none",
                  "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl",
                  wide ? "sm:max-w-3xl" : "sm:max-w-lg",
                )}
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 40 }}
                transition={{ type: "spring", stiffness: 420, damping: 38 }}
              >
                <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line sm:hidden" />
                <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
                  <div className="min-w-0">
                    <Dialog.Title className="text-lg font-bold text-ink">{title}</Dialog.Title>
                    {description ? <Dialog.Description className="mt-0.5 text-sm text-muted">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</Dialog.Description>}
                  </div>
                  <Dialog.Close className="rounded-lg p-1.5 text-muted transition-colors hover:bg-white/5 hover:text-ink" aria-label="Close">
                    <X className="h-5 w-5" />
                  </Dialog.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Confirmation dialog. */
export function Confirm({ open, onOpenChange, title, body, confirmLabel = "Confirm", danger, onConfirm }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; body?: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void | Promise<void>;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={async () => { await onConfirm(); onOpenChange(false); }}>{confirmLabel}</Button>
        </>
      }
    >
      {body && <div className="text-sm text-muted">{body}</div>}
    </Sheet>
  );
}

// ------------------------------------------------------------------ Dropdown menu

export function Menu({ trigger, items, align = "end" }: {
  trigger: React.ReactNode;
  items: ({ label: React.ReactNode; onSelect: () => void; danger?: boolean; icon?: React.ReactNode; disabled?: boolean } | "separator")[];
  align?: "start" | "end";
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          className="z-50 min-w-44 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-xl border border-line bg-elevated p-1 shadow-2xl data-[state=open]:animate-[menuIn_140ms_ease-out]"
        >
          {items.map((it, i) =>
            it === "separator" ? (
              <DropdownMenu.Separator key={i} className="my-1 h-px bg-line" />
            ) : (
              <DropdownMenu.Item
                key={i}
                disabled={it.disabled}
                onSelect={it.onSelect}
                className={cn(
                  "flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-white/8",
                  it.danger ? "text-bad" : "text-ink",
                )}
              >
                {it.icon}
                {it.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ------------------------------------------------------------------ Tooltip

export function Tip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  return (
    <RTooltip.Provider delayDuration={250}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content sideOffset={6} className="z-50 max-w-64 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-ink shadow-xl">
            {content}
          </RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}

// ------------------------------------------------------------------ Feedback

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function EmptyState({ icon, title, body, action, className }: { icon?: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-10 text-center", className)}>
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "accent" | "info"; className?: string }) {
  const tones = {
    neutral: "bg-white/6 text-muted border-line",
    good: "bg-good/12 text-good border-good/25",
    warn: "bg-warn/12 text-warn border-warn/25",
    bad: "bg-bad/12 text-bad border-bad/25",
    accent: "bg-peach/12 text-peach border-peach/25",
    info: "bg-info/12 text-info border-info/25",
  } as const;
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", tones[tone], className)}>{children}</span>;
}

export function ProgressBar({ value, max = 1, className, tone = "accent" }: { value: number; max?: number; className?: string; tone?: "accent" | "good" | "warn" | "bad" }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const color = { accent: "bg-peach", good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-bg/70", className)} role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className={cn("h-full rounded-full", color)} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

/** Smoothly animates between numeric values. Shows "–" for null. */
export function AnimatedNumber({ value, decimals = 0, className, suffix }: { value: number | null | undefined; decimals?: number; className?: string; suffix?: string }) {
  const mv = useMotionValue(value ?? 0);
  const text = useTransform(mv, (v) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: decimals, minimumFractionDigits: 0 }).format(v));
  React.useEffect(() => {
    if (value === null || value === undefined) return;
    const c = animate(mv, value, { duration: 0.5, ease: "easeOut" });
    return () => c.stop();
  }, [value, mv]);
  if (value === null || value === undefined) return <span className={cn("tnum", className)}>–</span>;
  return (
    <span className={cn("tnum", className)}>
      <motion.span>{text}</motion.span>
      {suffix}
    </span>
  );
}

export function Stat({ label, value, unit, sub, className }: { label: React.ReactNode; value: React.ReactNode; unit?: string; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="tnum text-2xl font-bold tracking-tight text-ink">{value}</span>
        {unit && <span className="text-sm text-muted">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Motion helpers

export function FadeIn({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay, ease: "easeOut" }}>
      {children}
    </motion.div>
  );
}

/** Expandable section with animated height. */
export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: "easeOut" }} className="overflow-hidden">
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export { toast, Toaster } from "./toast";
