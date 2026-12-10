"use client";
import * as React from "react";
import { Switch } from "@/components/ui";

export function Row({ id, title, description, control, extra }: { id: string; title: string; description?: React.ReactNode; control: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-semibold text-ink">{title}</label>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        {extra}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}

export function SwitchRow({ id, title, description, checked, onChange, extra }: {
  id: string; title: string; description?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; extra?: React.ReactNode;
}) {
  return <Row id={id} title={title} description={description} extra={extra} control={<Switch id={id} checked={checked} onCheckedChange={onChange} />} />;
}
