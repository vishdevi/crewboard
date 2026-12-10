"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { ProjectForm, TaskForm } from "@/components/forms";
import TaskTable from "@/components/TaskTable";
import {
  Avatar, Card, ConfirmDialog, EmptyState, ErrorBanner, Modal, PageHeader, PageLoader, Pagination, ProgressBar, ProjectStatusBadge,
} from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // "edit" | "task" | "delete"
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const project = useFetch(() => api.get(`/api/projects/${id}`), [id]);
  const tasks = useFetch(() => api.get("/api/tasks", { project_id: id, sort: "due_date", page, page_size: 8 }), [id, page]);

  if (project.loading && !project.data) return <PageLoader />;
  if (project.error) return <ErrorBanner message={project.error} onRetry={project.reload} />;
  const p = project.data;
  const canManageTasks = user.role === "admin" || (user.role === "project_manager" && p.manager?.id === user.id);
  const pct = p.task_count ? Math.round((p.completed_task_count * 100) / p.task_count) : 0;

  const remove = async () => {
    setBusy(true);
    try { await api.del(`/api/projects/${p.id}`); router.replace("/projects"); }
    catch (e) { setActionError(e.message); setModal(null); setBusy(false); }
  };

  return (
    <>
      <p className="crumb"><Link href="/projects">Projects</Link> / {p.name}</p>
      <PageHeader title={p.name} subtitle={p.description || "No description yet."}
        actions={<>
          {canManageTasks && <button className="btn btn-primary" onClick={() => setModal("task")}>New task</button>}
          {user.role === "admin" && <button className="btn" onClick={() => setModal("edit")}>Edit</button>}
          {user.role === "admin" && <button className="btn btn-danger-ghost" onClick={() => setModal("delete")}>Delete</button>}
        </>} />
      <ErrorBanner message={actionError} />
      <div className="grid-detail">
        <Card title="Details">
          <dl className="facts">
            <dt>Status</dt><dd><ProjectStatusBadge status={p.status} /></dd>
            <dt>Manager</dt><dd>{p.manager?.name || "Not assigned"}</dd>
            <dt>Start</dt><dd>{formatDate(p.start_date)}</dd>
            <dt>End</dt><dd>{formatDate(p.end_date)}</dd>
            <dt>Progress</dt>
            <dd><ProgressBar value={pct} label="Project progress" /><span className="muted">{p.completed_task_count} of {p.task_count} tasks completed</span></dd>
          </dl>
        </Card>
        <Card title={`Team (${p.developers.length})`}>
          {p.developers.length === 0 ? <p className="muted">No developers have been added yet.</p> : (
            <ul className="people">
              {p.developers.map((d) => <li key={d.id}><Avatar name={d.name} /><div><strong>{d.name}</strong><div className="muted">{d.email}</div></div></li>)}
            </ul>
          )}
        </Card>
      </div>
      <Card title="Tasks">
        <ErrorBanner message={tasks.error} onRetry={tasks.reload} />
        {tasks.loading && !tasks.data ? <PageLoader /> : tasks.data && tasks.data.items.length === 0 ? (
          <EmptyState title="No tasks in this project yet" hint={canManageTasks ? "Create a task and assign it to a developer." : undefined}
            action={canManageTasks ? <button className="btn btn-primary" onClick={() => setModal("task")}>New task</button> : null} />
        ) : tasks.data && (
          <>
            <TaskTable tasks={tasks.data.items} showProject={false} showAssignee={user.role !== "developer"} />
            <Pagination page={tasks.data.page} pages={tasks.data.pages} total={tasks.data.total} onChange={setPage} />
          </>
        )}
      </Card>
      {modal === "edit" && (
        <Modal title="Edit project" wide onClose={() => setModal(null)}>
          <ProjectForm project={p} onCancel={() => setModal(null)} onSaved={() => { setModal(null); project.reload(); }} />
        </Modal>
      )}
      {modal === "task" && (
        <Modal title="New task" wide onClose={() => setModal(null)}>
          <TaskForm defaultProjectId={p.id} onCancel={() => setModal(null)} onSaved={() => { setModal(null); tasks.reload(); project.reload(); }} />
        </Modal>
      )}
      {modal === "delete" && (
        <ConfirmDialog title="Delete project" danger busy={busy} confirmLabel="Delete project" onCancel={() => setModal(null)} onConfirm={remove}
          message={`"${p.name}" and its ${p.task_count} task${p.task_count === 1 ? "" : "s"}, comments and history will be permanently deleted.`} />
      )}
    </>
  );
}
