import { PageHeader } from "@/components/ui";
import { GlobalControls } from "@/features/admin/global-controls";
import { LogsPanel } from "@/features/admin/logs-panel";
import { PulseCards } from "@/features/admin/pulse-cards";
import { UsersTable } from "@/features/admin/users-table";
import { parseAdminFilters, type SearchParamsRecord } from "@/lib/admin/filters";
import { getAdminLogs, getAdminPulse, getAdminUsers, getAppConfig } from "@/lib/admin/queries";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

const settle = async <T,>(p: Promise<T>): Promise<{ data: T; error: null } | { data: null; error: string }> => {
  try {
    return { data: await p, error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : String(e) };
  }
};

function LoadError({ what, error }: { what: string; error: string }) {
  return (
    <div className="rounded-2xl border border-bad/30 bg-bad/10 p-4 text-sm text-bad" role="alert">
      Could not load {what}: {error}
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  // The layout shows the "needs Supabase" notice; render nothing else here.
  if (!isSupabaseConfigured()) return null;

  const filters = parseAdminFilters(await searchParams);
  // Every loader re-checks admin access itself (layouts do not re-run on every navigation).
  const [pulse, config, users, logs] = await Promise.all([
    settle(getAdminPulse()),
    settle(getAppConfig()),
    settle(getAdminUsers(filters.page)),
    settle(getAdminLogs(filters)),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader title="Admin" subtitle="Accounts, access and what is happening in Dusk." />
      {pulse.data ? <PulseCards pulse={pulse.data} /> : <LoadError what="the pulse" error={pulse.error} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        {config.data ? <GlobalControls config={config.data} /> : <LoadError what="settings" error={config.error} />}
        {users.data ? <UsersTable data={users.data} filters={filters} /> : <LoadError what="users" error={users.error} />}
      </div>
      <LogsPanel logs={logs.data} filters={filters} error={logs.error} />
    </div>
  );
}
