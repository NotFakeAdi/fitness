"use client";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { WorkoutScreen } from "@/features/training/workout-screen";

export default function Page() {
  // WorkoutScreen reads ?start= with useSearchParams, so it sits in a Suspense boundary.
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-64 max-w-2xl" />}>
      <WorkoutScreen />
    </Suspense>
  );
}
