import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { ProgressView } from "@/features/progress/progress-view";

export const metadata: Metadata = { title: "Progress" };

export default function Page() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-48" /><Skeleton className="h-64" /></div>}>
      <ProgressView />
    </Suspense>
  );
}
