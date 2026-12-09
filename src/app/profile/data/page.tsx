import type { Metadata } from "next";
import { DataPage } from "@/features/data/data-page";

export const metadata: Metadata = { title: "Data & backup" };

export default function Page() {
  return <DataPage />;
}
