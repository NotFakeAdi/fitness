"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, EmptyState, Field, Input, NativeSelect, TabPanel, Tabs } from "@/components/ui";
import { LOGS_LIMIT, filtersToQuery, type AdminFilters, type AdminTab } from "@/lib/admin/filters";
import type { AdminLogs } from "@/lib/admin/queries";
import { ACTIVITY_ACTIONS } from "@/lib/admin/types";
import { When } from "./format";

const TABS: { value: AdminTab; label: string }[] = [
  { value: "activity", label: "Activity" },
  { value: "errors", label: "Errors" },
  { value: "feedback", label: "Feedback" },
];

const ACTION_LABEL: Record<(typeof ACTIVITY_ACTIONS)[number], string> = {
  login: "Login",
  workout_finished: "Workout finished",
  sync_completed: "Sync completed",
  food_logged: "Food logged",
};

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  const empty = !value || (typeof value === "object" && Object.keys(value as object).length === 0);
  if (empty) return null;
  return (
    <details className="mt-2 rounded-lg border border-line/60 bg-bg/50 text-xs">
      <summary className="cursor-pointer select-none px-2.5 py-1.5 font-semibold text-muted hover:text-ink">{label}</summary>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all px-2.5 pb-2.5 text-ink/90">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function Who({ email, userId }: { email: string | null; userId: string | null }) {
  if (!userId) return <span className="text-muted">Anonymous</span>;
  return <span className="break-all text-ink" title={userId}>{email ?? `${userId.slice(0, 8)}…`}</span>;
}

function Filters({ filters }: { filters: AdminFilters }) {
  const router = useRouter();
  const [email, setEmail] = React.useState(filters.email ?? "");
  const [q, setQ] = React.useState(filters.q ?? "");
  const [action, setAction] = React.useState(filters.action ?? "");
  const [from, setFrom] = React.useState(filters.from ?? "");
  const [to, setTo] = React.useState(filters.to ?? "");

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const next: AdminFilters = {
      ...filters,
      email: email.trim() || null,
      q: filters.tab === "activity" ? null : q.trim() || null,
      action: filters.tab === "activity" && action ? (action as AdminFilters["action"]) : null,
      from: from || null,
      to: to || null,
    };
    router.push(`/admin${filtersToQuery(next)}#logs`, { scroll: false });
  };
  const clear = () => {
    setEmail(""); setQ(""); setAction(""); setFrom(""); setTo("");
    router.push(`/admin${filtersToQuery({ tab: filters.tab, page: filters.page })}#logs`, { scroll: false });
  };
  const active = !!(filters.email || filters.q || filters.action || filters.from || filters.to);

  return (
    <form onSubmit={apply} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Log filters">
      <Field label="User email">
        <Input type="search" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@…" autoComplete="off" />
      </Field>
      {filters.tab === "activity" ? (
        <Field label="Action">
          <NativeSelect value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">All actions</option>
            {ACTIVITY_ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
          </NativeSelect>
        </Field>
      ) : (
        <Field label="Search text">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={filters.tab === "errors" ? "Message or source" : "Message or route"} autoComplete="off" />
        </Field>
      )}
      <Field label="From">
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </Field>
      <Field label="To">
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <div className="flex items-end gap-2">
        <Button type="submit" className="flex-1">Apply</Button>
        {active && <Button variant="ghost" onClick={clear}>Clear</Button>}
      </div>
    </form>
  );
}

function Rows({ logs }: { logs: AdminLogs }) {
  if (logs.rows.length === 0) return <EmptyState title="Nothing here" body="No rows match these filters." />;
  return (
    <ul className="space-y-2">
      {logs.tab === "activity" &&
        logs.rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-line/60 bg-bg/40 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge tone="info">{ACTION_LABEL[r.action] ?? r.action}</Badge>
                <Who email={r.email} userId={r.user_id} />
              </div>
              <When iso={r.created_at} className="text-xs text-muted" />
            </div>
            <JsonBlock label="Metadata" value={r.metadata} />
          </li>
        ))}
      {logs.tab === "errors" &&
        logs.rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-line/60 bg-bg/40 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge tone="bad">{r.source}</Badge>
                <Who email={r.email} userId={r.user_id} />
              </div>
              <When iso={r.created_at} className="text-xs text-muted" />
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words font-mono text-xs text-ink/90">{r.message}</p>
            <JsonBlock label="Metadata" value={r.metadata} />
          </li>
        ))}
      {logs.tab === "feedback" &&
        logs.rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-line/60 bg-bg/40 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Who email={r.email} userId={r.user_id} />
                {r.route && <Badge>{r.route}</Badge>}
              </div>
              <When iso={r.created_at} className="text-xs text-muted" />
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-ink">{r.message}</p>
            <JsonBlock label="Device" value={r.device_info} />
          </li>
        ))}
    </ul>
  );
}

export function LogsPanel({ logs, filters, error }: { logs: AdminLogs | null; filters: AdminFilters; error?: string | null }) {
  const router = useRouter();
  const onTab = (v: string) => {
    // Filters are tab-specific; switching tabs keeps only email and dates.
    const next = { ...filters, tab: v as AdminTab, q: null, action: null };
    router.push(`/admin${filtersToQuery(next)}#logs`, { scroll: false });
  };
  return (
    <Card id="logs" data-testid="admin-logs">
      <Tabs value={filters.tab} onValueChange={onTab} tabs={TABS}>
        <TabPanel value={filters.tab}>
          {/* key: reset local filter inputs when the tab or URL filters change */}
          <Filters key={filtersToQuery(filters)} filters={filters} />
          {error ? (
            <EmptyState title="Could not load logs" body={error} />
          ) : logs ? (
            <>
              <Rows logs={logs} />
              {logs.rows.length >= LOGS_LIMIT && <p className="mt-3 text-center text-xs text-muted">Showing the newest {LOGS_LIMIT}. Narrow the filters to see older rows.</p>}
            </>
          ) : null}
        </TabPanel>
      </Tabs>
    </Card>
  );
}
