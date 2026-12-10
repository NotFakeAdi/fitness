"use client";
import { usePathname } from "next/navigation";
import { BroadcastBanner } from "@/features/feedback/broadcast-banner";
import { FeedbackButton } from "@/features/feedback/feedback-button";
import { InstallPrompt } from "@/features/feedback/install-prompt";
import { useSignedInUser } from "@/features/feedback/use-signed-in-user";
import { useLiveSession } from "@/features/training/hooks";

/**
 * Tester utilities for the app shell: broadcast banner, install prompt and the
 * feedback button. Mount once inside AppShell (inside its MotionConfig), e.g.
 * next to <Toaster />. The banner and the feedback button need Supabase and a
 * signed-in user; the install prompt works in local-only mode too.
 * All of it hides in workout focus mode (/training/workout).
 */
export function TesterTools() {
  const pathname = usePathname();
  const user = useSignedInUser();
  const live = useLiveSession();
  if (pathname.startsWith("/training/workout")) return null;

  return (
    <>
      {/* Notices: under the mobile top bar; top-right on desktop. */}
      <div className="pointer-events-none fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-40 flex flex-col gap-2 sm:left-auto sm:w-[24rem] lg:right-6 lg:top-6">
        {user && <BroadcastBanner user={user} />}
        <InstallPrompt />
      </div>
      {user && <FeedbackButton user={user} lifted={!!live} />}
    </>
  );
}
