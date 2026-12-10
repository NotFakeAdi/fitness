"use client";
import * as React from "react";
import Link from "next/link";
import { Badge, Button, Card, CardTitle, Confirm, EmptyState, buttonClass, toast } from "@/components/ui";
import { setUserAccess } from "@/lib/admin/actions";
import { checkAccessChange, filtersToQuery, type AdminFilters } from "@/lib/admin/filters";
import type { AdminUserRow, AdminUsersPage } from "@/lib/admin/queries";
import type { ProfileStatus } from "@/lib/admin/types";
import { When } from "./format";

function RoleBadge({ role }: { role: AdminUserRow["role"] }) {
  return <Badge tone={role === "admin" ? "accent" : "neutral"}>{role === "admin" ? "Admin" : "User"}</Badge>;
}
function StatusBadge({ status }: { status: AdminUserRow["status"] }) {
  return <Badge tone={status === "active" ? "good" : "bad"}>{status === "active" ? "Active" : "Revoked"}</Badge>;
}

export function UsersTable({ data, filters }: { data: AdminUsersPage; filters: AdminFilters }) {
  const [pending, setPending] = React.useState<{ user: AdminUserRow; next: ProfileStatus } | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const blockedReason = (u: AdminUserRow) => {
    if (u.status !== "active") return null;
    const r = checkAccessChange({ actorId: data.currentUserId, target: u, next: "revoked", activeAdminCount: data.activeAdminCount });
    return r.ok ? null : r.error;
  };

  const confirm = async () => {
    if (!pending) return;
    const { user, next } = pending;
    setBusyId(user.id);
    const res = await setUserAccess(user.id, next);
    setBusyId(null);
    if (res.ok) {
      // The action's revalidatePath('/admin') re-renders the server data (badges, buttons).
      toast.success(next === "revoked" ? "Access revoked" : "Access restored", { body: user.email ?? user.id });
    } else {
      toast.error("Could not change access", { body: res.error });
    }
  };

  const action = (u: AdminUserRow) => {
    const reason = blockedReason(u);
    const next: ProfileStatus = u.status === "active" ? "revoked" : "active";
    return (
      <Button
        size="sm"
        variant={next === "revoked" ? "danger" : "outline"}
        disabled={!!reason || busyId === u.id}
        title={reason ?? undefined}
        onClick={() => setPending({ user: u, next })}
      >
        {busyId === u.id ? "Saving…" : next === "revoked" ? "Revoke" : "Restore"}
      </Button>
    );
  };

  const lastPage = Math.max(0, Math.ceil(data.total / data.perPage) - 1);
  const pageHref = (page: number) => `/admin${filtersToQuery({ ...filters, page })}#users`;

  return (
    <Card id="users" data-testid="admin-users">
      <CardTitle action={<span className="tnum text-xs text-muted">{data.total} total</span>}>Users & access</CardTitle>

      {data.users.length === 0 ? (
        <EmptyState title="No users yet" body="Profiles appear here when people sign up." />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Email</th>
                  <th className="py-2 pr-3 font-semibold">Role</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Created</th>
                  <th className="py-2 pr-3 font-semibold">Last sign-in</th>
                  <th className="py-2 text-right font-semibold"><span className="sr-only">Access</span></th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className="border-b border-line/50 last:border-0">
                    <td className="max-w-64 truncate py-2.5 pr-3 font-medium text-ink" title={u.email ?? u.id}>
                      {u.email ?? <span className="text-muted">No email</span>}
                      {u.id === data.currentUserId && <span className="ml-1.5 text-xs text-muted">(you)</span>}
                    </td>
                    <td className="py-2.5 pr-3"><RoleBadge role={u.role} /></td>
                    <td className="py-2.5 pr-3"><StatusBadge status={u.status} /></td>
                    <td className="py-2.5 pr-3 text-muted"><When iso={u.created_at} dateOnly /></td>
                    <td className="py-2.5 pr-3 text-muted"><When iso={u.last_sign_in_at} /></td>
                    <td className="py-2.5 text-right">{action(u)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-2 md:hidden">
            {data.users.map((u) => (
              <li key={u.id} className="rounded-xl border border-line/60 bg-bg/40 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-all font-medium text-ink">
                    {u.email ?? <span className="text-muted">No email</span>}
                    {u.id === data.currentUserId && <span className="ml-1.5 text-xs text-muted">(you)</span>}
                  </p>
                  <div className="flex shrink-0 gap-1">
                    <RoleBadge role={u.role} />
                    <StatusBadge status={u.status} />
                  </div>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted">Created</dt>
                  <dd className="text-right text-ink"><When iso={u.created_at} dateOnly /></dd>
                  <dt className="text-muted">Last sign-in</dt>
                  <dd className="text-right text-ink"><When iso={u.last_sign_in_at} /></dd>
                </dl>
                <div className="mt-2 flex justify-end">{action(u)}</div>
              </li>
            ))}
          </ul>
        </>
      )}

      {lastPage > 0 && (
        <nav className="mt-4 flex items-center justify-between gap-2 text-sm" aria-label="Users pages">
          {data.page > 0 ? <Link className={buttonClass("outline", "sm")} href={pageHref(data.page - 1)}>Previous</Link> : <span />}
          <span className="tnum text-muted">Page {data.page + 1} of {lastPage + 1}</span>
          {data.page < lastPage ? <Link className={buttonClass("outline", "sm")} href={pageHref(data.page + 1)}>Next</Link> : <span />}
        </nav>
      )}

      <Confirm
        open={!!pending}
        onOpenChange={(v) => !v && setPending(null)}
        title={pending?.next === "revoked" ? "Revoke access?" : "Restore access?"}
        danger={pending?.next === "revoked"}
        confirmLabel={pending?.next === "revoked" ? "Revoke" : "Restore"}
        body={
          pending?.next === "revoked"
            ? `${pending.user.email ?? "This user"} will be signed out and blocked from signing in. Their data is kept and access can be restored later.`
            : `${pending?.user.email ?? "This user"} will be able to sign in and sync again.`
        }
        onConfirm={confirm}
      />
    </Card>
  );
}
