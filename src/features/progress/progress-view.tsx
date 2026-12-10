"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, FileBarChart, ListTree } from "lucide-react";
import { PageHeader, TabPanel, Tabs, buttonClass } from "@/components/ui";
import { RangeProvider } from "./range-bar";
import { StrengthTab } from "./strength-tab";
import { BodyweightTab } from "./bodyweight-tab";
import { MeasurementsTab } from "./measurements-tab";
import { CardioTab } from "./cardio-tab";
import { RecoveryTab } from "./recovery-tab";
import { HealthTab } from "@/features/health/health-tab";
import { useHealthDaily } from "@/features/health/data";

const TABS = [
  { value: "strength", label: "Strength" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "measurements", label: "Measurements" },
  { value: "cardio", label: "Cardio" },
  { value: "recovery", label: "Recovery" },
  // Only listed once Apple Health data has arrived (Settings → Apple Health).
  { value: "health", label: "Health" },
] as const;
type TabValue = (typeof TABS)[number]["value"];

export function ProgressHeaderLinks() {
  return (
    <>
      <Link href="/progress/reports" className={buttonClass("secondary", "md")}><FileBarChart className="h-4 w-4" /> Reports</Link>
      <Link href="/progress/calendar" className={buttonClass("secondary", "md")}><CalendarDays className="h-4 w-4" /> Calendar</Link>
      <Link href="/progress/timeline" className={buttonClass("secondary", "md")}><ListTree className="h-4 w-4" /> Timeline</Link>
    </>
  );
}

export function ProgressView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get("tab");
  const health = useHealthDaily();
  const tabs = TABS.filter((t) => t.value !== "health" || (health?.length ?? 0) > 0 || raw === "health");
  const tab: TabValue = tabs.some((t) => t.value === raw) ? (raw as TabValue) : "strength";
  const editId = params.get("edit");
  const date = params.get("date");

  const setTab = (v: string) => router.replace(`${pathname}?tab=${v}`, { scroll: false });
  // Drop one-shot params (edit / date) once the tab has opened its sheet.
  const clearOneShot = React.useCallback(() => {
    router.replace(`${pathname}?tab=${tab}`, { scroll: false });
  }, [router, pathname, tab]);

  return (
    <RangeProvider>
      {/* Called, not rendered, so PageHeader sees the three links and tiles them on phones. */}
      <PageHeader title="Progress" actions={ProgressHeaderLinks()} />
      <Tabs value={tab} onValueChange={setTab} tabs={tabs.map((t) => ({ value: t.value, label: t.label }))}>
        <TabPanel value="strength"><StrengthTab /></TabPanel>
        <TabPanel value="bodyweight"><BodyweightTab editId={tab === "bodyweight" ? editId : null} onEditHandled={clearOneShot} /></TabPanel>
        <TabPanel value="measurements"><MeasurementsTab /></TabPanel>
        <TabPanel value="cardio"><CardioTab editId={tab === "cardio" ? editId : null} onEditHandled={clearOneShot} /></TabPanel>
        <TabPanel value="recovery"><RecoveryTab openDate={tab === "recovery" ? date : null} onOpenHandled={clearOneShot} /></TabPanel>
        {tabs.some((t) => t.value === "health") && <TabPanel value="health"><HealthTab /></TabPanel>}
      </Tabs>
    </RangeProvider>
  );
}
