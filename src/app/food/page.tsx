"use client";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { DiaryView } from "@/features/food/diary-view";

export default function FoodPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-9 w-48" /><Skeleton className="h-44" /><Skeleton className="h-64" /></div>}>
      <DiaryView />
    </Suspense>
  );
}
