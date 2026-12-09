"use client";
import * as React from "react";
import { Input, NumberInput } from "@/components/ui";

/**
 * Inputs bound to a stored value that save on every change.
 *
 * While the field has focus it shows what you typed, not the stored value,
 * so a slow write echoing back from IndexedDB can never overwrite a keystroke.
 * When focus leaves, the stored value is shown again.
 */
export function LiveNumberInput({
  value, onSave, ...rest
}: Omit<React.ComponentProps<typeof NumberInput>, "value" | "onValue" | "onFocus" | "onBlur"> & {
  value: number | null;
  onSave: (v: number | null) => void;
}) {
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState<number | null>(value);
  return (
    <NumberInput
      {...rest}
      value={focused ? draft : value}
      onFocus={() => { setDraft(value); setFocused(true); }}
      onBlur={() => setFocused(false)}
      onValue={(v) => { setDraft(v); onSave(v); }}
    />
  );
}

export function LiveTextInput({
  value, onSave, ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onFocus" | "onBlur"> & {
  value: string;
  onSave: (v: string) => void;
}) {
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  return (
    <Input
      {...rest}
      value={focused ? draft : value}
      onFocus={() => { setDraft(value); setFocused(true); }}
      onBlur={() => setFocused(false)}
      onChange={(e) => { setDraft(e.target.value); onSave(e.target.value); }}
    />
  );
}
