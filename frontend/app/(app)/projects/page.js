"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { useDebounce, useFetch } from "@/lib/hooks";
import { PROJECT_STATUS, formatDate } from "@/lib/format";
import { ProjectForm } from "@/components/forms";
import { EmptyState, ErrorBanner, Modal, PageHeader, PageLoader, Pagination, ProgressBar, ProjectStatusBadge } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function ProjectsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ q: "", status: "" });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounce(filters.q);
  const { data, loading, error, reload } = useFetch(
    () => api.get("/api/projects", { q, status: filters.status, page, page_size: 10 }), [q, filters.status, page]
  );
  const change = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); };

  return (
    <>
      <PageHeader title="Projects"
        subtitle={user.role === "admin" ? "All projects in the organisation." : user.role === "project_manager" ? "Projects you manage." : "Projects you are part of."}
        actions={user.role === "admin" && <button className="btn btn-primary" onClick={() => setCreating(true)}>New project</button>} />
      <div className="filters">
        <input type="search" placeholder="Search projects" value={filters.q} onChange={change("q")} aria-label="Search projects" />
        <select value={filters.status} onChange={change("status")} aria-label="Filter by status">
          <option value="">All statuses</option>
          {Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <ErrorBanner message={error} onRetry={reload} />
      {loading && !data ? <PageLoader /> : data && data.items.length === 0 ? (
        <EmptyState title="No projects found" hint={filters.q || filters.status ? "Try clearing the filters." : user.role === "admin" ? "Create the first project to get started." : "You haven't been added to a project yet."}
          action={user.role === "admin" && !filters.q && !filters.status ? <button className="btn btn-primary" onClick={() => setCreating(true)}>New project</button> : null} />
      ) : data && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Project</th><th>Status</th><th>Manager</th><th>Timeline</th><th>Progress</th></tr></thead>
              <tbody>
                {data.items.map((p) => {
                  const pct = p.task_count ? Math.round((p.completed_task_count * 100) / p.task_count) : 0;
                  return (
                    <tr key={p.id}>
                      <td><Link href={`/projects/${p.id}`} className="row-link">{p.name}</Link><div className="muted clamp">{p.description}</div></td>
                      <td><ProjectStatusBadge status={p.status} /></td>
                      <td>{p.manager?.name || "-"}</td>
                      <td className="nowrap">{formatDate(p.start_date)} to {formatDate(p.end_date)}</td>
                      <td className="progress-cell"><ProgressBar value={pct} label={`${p.name} progress`} /><span className="muted">{p.completed_task_count}/{p.task_count} tasks</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
        </>
      )}
      {creating && (
        <Modal title="New project" wide onClose={() => setCreating(false)}>
          <ProjectForm onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}
