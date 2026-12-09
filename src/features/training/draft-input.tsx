"use client";
import * as React from "react";
import { NumberInput, Textarea } from "@/components/ui";
import { flush, isPending, schedule } from "./persist";

/**
 * Number field that persists as you type (debounced ~300 ms, flushed on blur).
 * Keeps a local draft so typing is never interrupted by the database round-trip, and adopts
 * external changes (e.g. a one-tap fill) whenever no write is pending for this field.
 */
export function DraftNumber({
  value, onCommit, saveKey, decimals = true, className, ...rest
}: {
  value: number | null;
  onCommit: (v: number | null) => Promise<unknown>;
  saveKey: string;
  decimals?: boolean;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [local, setLocal] = React.useState<number | null>(value);
  const [prev, setPrev] = React.useState<number | null>(value);
  if (value !== prev) {
    setPrev(value);
    if (!isPending(saveKey)) setLocal(value);
  }
  return (
    <NumberInput
      value={local}
      decimals={decimals}
      className={className}
      onValue={(v) => {
        setLocal(v);
        schedule(saveKey, () => onCommit(v));
      }}
      {...rest}
      onBlur={(e) => {
        void flush(saveKey);
        rest.onBlur?.(e);
      }}
    />
  );
}

/** Textarea that persists as you type (debounced, flushed on blur). */
export function DraftText({
  value, onCommit, saveKey, className, ...rest
}: {
  value: string;
  onCommit: (v: string) => Promise<unknown>;
  saveKey: string;
  className?: string;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const [local, setLocal] = React.useState(value);
  const [prev, setPrev] = React.useState(value);
  if (value !== prev) {
    setPrev(value);
    if (!isPending(saveKey)) setLocal(value);
  }
  return (
    <Textarea
      value={local}
      className={className}
      onChange={(e) => {
        setLocal(e.target.value);
        const v = e.target.value;
        schedule(saveKey, () => onCommit(v), 400);
      }}
      {...rest}
      onBlur={(e) => {
        void flush(saveKey);
        rest.onBlur?.(e);
      }}
    />
  );
}

/** Text input that persists as you type. */
export function DraftLine({
  value, onCommit, saveKey, className, ...rest
}: {
  value: string;
  onCommit: (v: string) => Promise<unknown>;
  saveKey: string;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [local, setLocal] = React.useState(value);
  const [prev, setPrev] = React.useState(value);
  if (value !== prev) {
    setPrev(value);
    if (!isPending(saveKey)) setLocal(value);
  }
  return (
    <input
      value={local}
      className={className}
      onChange={(e) => {
        setLocal(e.target.value);
        const v = e.target.value;
        schedule(saveKey, () => onCommit(v), 400);
      }}
      {...rest}
      onBlur={(e) => {
        void flush(saveKey);
        rest.onBlur?.(e);
      }}
    />
  );
}
