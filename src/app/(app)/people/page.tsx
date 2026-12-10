import type { Metadata } from "next";
import { PeopleView } from "@/features/social/people-view";

export const metadata: Metadata = { title: "People" };

export default function Page() {
  return <PeopleView sharingHref="/profile#sharing" />;
}
