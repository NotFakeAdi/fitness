"use client";
import { useParams } from "next/navigation";
import { FriendProfile } from "@/features/social/friend-profile";

export default function Page() {
  const { username } = useParams<{ username: string }>();
  return <FriendProfile username={decodeURIComponent(username ?? "").toLowerCase()} />;
}
