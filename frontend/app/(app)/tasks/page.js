"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useDebounce, useFetch } from "@/lib/hooks";
import { PRIORITY, STATUS } from "@/lib/format";
import { TaskForm } from "@/components/forms";
import TaskTable from "@/components/TaskTable";
import { EmptyState, ErrorBanner, Modal, PageHeader, PageLoader, Pagination } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function TasksPage() {
  const { user } = useAuth();
  const [f, setF] = useState({ q: "", status: "", priority: "", overdue: "", sort: "due_date" });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounce(f.q);
  const canCreate = user.role !== "developer";
  const filtered = f.q || f.status || f.priority || f.overdue;

  const { data, loading, error, reload } = useFetch(
    () => api.get("/api/tasks", { q, status: f.status, priority: f.priority, overdue: f.overdue, sort: f.sort, page, page_size: 10 }),
    [q, f.status, f.priority, f.overdue, f.sort, page]
  );
  const change = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };

  return (
    <>
      <PageHeader title={user.role === "developer" ? "My tasks" : "Tasks"}
        subtitle={user.role === "developer" ? "Tasks assigned to you." : "Create, assign and review tasks."}
        actions={canCreate && <button className="btn btn-primary" onClick={() => setCreating(true)}>New task</button>} />
      <div className="filters">
        <input type="search" placeholder="Search by title" value={f.q} onChange={change("q")} aria-label="Search tasks" />
        <select value={f.status} onChange={change("status")} aria-label="Filter by status">
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={f.priority} onChange={change("priority")} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {Object.entries(PRIORITY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={f.overdue} onChange={change("overdue")} aria-label="Filter by due state">
          <option value="">Any due date</option><option value="true">Overdue only</option>
        </select>
        <select value={f.sort} onChange={change("sort")} aria-label="Sort tasks">
          <option value="due_date">Due soonest</option><option value="-due_date">Due latest</option><option value="-created_at">Newest first</option>
        </select>
      </div>
      <ErrorBanner message={error} onRetry={reload} />
      {loading && !data ? <PageLoader /> : data && data.items.length === 0 ? (
        <EmptyState title={filtered ? "No tasks match these filters" : "No tasks yet"}
          hint={filtered ? "Try clearing a filter." : canCreate ? "Create a task and assign it to a developer." : "When a manager assigns you a task, it will appear here."}
          action={canCreate && !filtered ? <button className="btn btn-primary" onClick={() => setCreating(true)}>New task</button> : null} />
      ) : data && (
        <>
          <TaskTable tasks={data.items} showAssignee={user.role !== "developer"} />
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
        </>
      )}
      {creating && (
        <Modal title="New task" wide onClose={() => setCreating(false)}>
          <TaskForm onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}
