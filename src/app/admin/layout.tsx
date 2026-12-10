import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Toaster } from "@/components/ui";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUserAndProfile } from "@/lib/supabase/session";

// Per-request: the admin check reads cookies and must never be cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

function AdminChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2 font-bold tracking-tight text-ink">
            <ShieldCheck className="h-5 w-5 text-peach" aria-hidden />
            Dusk admin
          </div>
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-muted transition-colors hover:bg-white/5 hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">{children}</main>
      <Toaster />
    </div>
  );
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) {
    return (
      <AdminChrome>
        <div className="mx-auto max-w-lg rounded-2xl border border-line/70 bg-surface/90 p-6 text-center shadow-[var(--shadow-card)]" data-testid="admin-not-configured">
          <h1 className="text-xl font-bold text-ink">Admin needs Supabase configured</h1>
          <p className="mt-2 text-sm text-muted">
            Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, then restart the server. This build runs
            local-only, so there are no accounts to manage.
          </p>
        </div>
      </AdminChrome>
    );
  }

  const { user, profile } = await getCurrentUserAndProfile();
  if (!user) redirect("/login?next=/admin");
  if (profile?.role !== "admin" || profile.status !== "active") redirect("/dashboard");

  return <AdminChrome>{children}</AdminChrome>;
}
