import type { Metadata } from "next";
import { ReportsView } from "@/features/progress/reports-view";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return <ReportsView />;
}
