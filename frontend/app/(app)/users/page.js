"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useDebounce, useFetch } from "@/lib/hooks";
import { formatDate, ROLE } from "@/lib/format";
import { UserForm } from "@/components/forms";
import { Avatar, Chip, ConfirmDialog, EmptyState, ErrorBanner, Modal, PageHeader, PageLoader, Pagination, RoleBadge } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function UsersPage() {
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ q: "", role: "", is_active: "" });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // null | "new" | user
  const [toDeactivate, setToDeactivate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const q = useDebounce(filters.q);

  const { data, loading, error, reload } = useFetch(
    () => api.get("/api/users", { q, role: filters.role, is_active: filters.is_active, page, page_size: 10 }),
    [q, filters.role, filters.is_active, page]
  );
  const change = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); };

  const deactivate = async () => {
    setBusy(true);
    try { await api.del(`/api/users/${toDeactivate.id}`); setToDeactivate(null); reload(); }
    catch (e) { setActionError(e.message); setToDeactivate(null); }
    finally { setBusy(false); }
  };
  const reactivate = async (u) => {
    try { await api.put(`/api/users/${u.id}`, { is_active: true }); reload(); } catch (e) { setActionError(e.message); }
  };

  return (
    <>
      <PageHeader title="Users" subtitle="Create accounts, assign roles and deactivate people who have left."
        actions={<button className="btn btn-primary" onClick={() => setEditing("new")}>New user</button>} />
      <div className="filters">
        <input type="search" placeholder="Search by name or email" value={filters.q} onChange={change("q")} aria-label="Search users" />
        <select value={filters.role} onChange={change("role")} aria-label="Filter by role">
          <option value="">All roles</option>
          {Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={filters.is_active} onChange={change("is_active")} aria-label="Filter by status">
          <option value="">Any status</option><option value="true">Active</option><option value="false">Deactivated</option>
        </select>
      </div>
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />
      {loading && !data ? <PageLoader /> : data && data.items.length === 0 ? (
        <EmptyState title="No users match these filters" hint="Try a different search or clear the filters." />
      ) : data && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Joined</th><th /></tr></thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td><div className="person"><Avatar name={u.name} /><div><strong>{u.name}</strong><div className="muted">{u.email}</div></div></div></td>
                    <td><RoleBadge role={u.role} /></td>
                    <td>{u.is_active ? <Chip color="#2f855a">Active</Chip> : <Chip color="#7b8a96">Deactivated</Chip>}</td>
                    <td>{formatDate(u.created_at.slice(0, 10))}</td>
                    <td className="actions">
                      <button className="btn btn-sm" onClick={() => setEditing(u)}>Edit</button>
                      {u.id !== me.id && (u.is_active
                        ? <button className="btn btn-sm btn-danger-ghost" onClick={() => setToDeactivate(u)}>Deactivate</button>
                        : <button className="btn btn-sm" onClick={() => reactivate(u)}>Reactivate</button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
        </>
      )}
      {editing && (
        <Modal title={editing === "new" ? "New user" : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <UserForm user={editing === "new" ? null : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
        </Modal>
      )}
      {toDeactivate && (
        <ConfirmDialog title="Deactivate user" danger busy={busy} confirmLabel="Deactivate" onCancel={() => setToDeactivate(null)} onConfirm={deactivate}
          message={`${toDeactivate.name} will no longer be able to sign in. Their tasks, comments and history are kept.`} />
      )}
    </>
  );
}
