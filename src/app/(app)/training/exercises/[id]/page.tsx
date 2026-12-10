"use client";
import { use } from "react";
import { ExerciseDetail } from "@/features/exercises/exercise-detail";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ExerciseDetail id={decodeURIComponent(id)} />;
}
