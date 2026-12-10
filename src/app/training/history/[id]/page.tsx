"use client";
import { useParams } from "next/navigation";
import { SessionDetail } from "@/features/training/history";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <SessionDetail id={id} />;
}
