import type { Metadata } from "next";
import { TimelineView } from "@/features/progress/timeline-view";

export const metadata: Metadata = { title: "Timeline" };

export default function Page() {
  return <TimelineView />;
}
