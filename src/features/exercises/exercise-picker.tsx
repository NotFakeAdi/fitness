"use client";
// Placeholder: the exercise-library module implements this (search + filters + create custom).
export interface ExercisePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (exerciseId: string) => void;
  title?: string;
}
export function ExercisePicker(_props: ExercisePickerProps) {
  return null;
}
