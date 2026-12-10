"use client";
import * as React from "react";
import { cn } from "@/lib/cn";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "xl" | "icon";

const btnBase =
  "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background,color,transform,box-shadow] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";
const btnVariant: Record<ButtonVariant, string> = {
  primary: "bg-peach text-bg hover:brightness-110 shadow-[0_8px_24px_-12px_rgba(199,243,107,0.55)]",
  secondary: "bg-elevated text-ink hover:border-muted border border-line",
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
