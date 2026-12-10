"use client";
import * as React from "react";
import type { DateKey } from "@/lib/types";
import { CardioSheet } from "./cardio-sheet";
import { CheckInSheet } from "./check-in-sheet";
import { MeasurementSheet } from "./measurement-sheet";
import { WeighInSheet } from "./weigh-in-sheet";

export type LogKind = "weighin" | "cardio" | "checkin" | "measurement";

/** One place that owns the open state of every log sheet. */
export function useLogSheets() {
  const [open, setOpen] = React.useState<LogKind | null>(null);
  const [date, setDate] = React.useState<DateKey | undefined>(undefined);
  const openSheet = React.useCallback((k: LogKind, d?: DateKey) => { setDate(d); setOpen(k); }, []);
  const sheets = (
    <>
      <WeighInSheet open={open === "weighin"} onOpenChange={(v) => !v && setOpen(null)} defaultDate={date} />
      <CardioSheet open={open === "cardio"} onOpenChange={(v) => !v && setOpen(null)} defaultDate={date} />
      <CheckInSheet open={open === "checkin"} onOpenChange={(v) => !v && setOpen(null)} date={date} />
      <MeasurementSheet open={open === "measurement"} onOpenChange={(v) => !v && setOpen(null)} />
    </>
  );
  return { open: openSheet, sheets };
}
