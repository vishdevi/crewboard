"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { STATUS, formatDate, formatDateTime } from "@/lib/format";
import { TaskForm } from "@/components/forms";
import {
  Avatar, Card, ConfirmDialog, EmptyState, ErrorBanner, Modal, OverdueFlag, PageHeader, PageLoader, PriorityBadge, RoleBadge, StatusBadge,
} from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function TaskDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const router = useRouter();
  const task = useFetch(() => api.get(`/api/tasks/${id}`), [id]);
  const comments = useFetch(() => api.get(`/api/tasks/${id}/comments`, { page_size: 100 }), [id]);
  const activity = useFetch(() => api.get(`/api/tasks/${id}/activity`, { page_size: 50 }), [id]);
  const [modal, setModal] = useState(null);
  const [text, setText] = useState("");
  const [commentError, setCommentError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  if (task.loading && !task.data) return <PageLoader />;
  if (task.error) return <ErrorBanner message={task.error} onRetry={task.reload} />;
  const t = task.data;
  const isDev = user.role === "developer";
  const canManage = user.role === "admin" || (user.role === "project_manager"); // backend re-checks ownership
  const allowed = isDev ? (t.status === "completed" ? [] : ["pending", "in_progress", "in_review"]) : Object.keys(STATUS);

  const refresh = () => { task.reload(); activity.reload(); };
  const setStatus = async (status) => {
    setActionError("");
    try { await api.patch(`/api/tasks/${t.id}/status`, { status }); refresh(); }
    catch (e) { setActionError(e.message); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api.del(`/api/tasks/${t.id}`); router.replace("/tasks"); }
    catch (e) { setActionError(e.message); setModal(null); setBusy(false); }
  };
  const addComment = async (e) => {
    e.preventDefault();
    if (!text.trim()) return setCommentError("Write a comment before posting.");
    setCommentError(""); setBusy(true);
    try { await api.post(`/api/tasks/${t.id}/comments`, { content: text }); setText(""); comments.reload(); }
    catch (err) { setCommentError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <p className="crumb"><Link href="/tasks">Tasks</Link> / <Link href={`/projects/${t.project.id}`}>{t.project.name}</Link></p>
      <PageHeader title={t.title}
        subtitle={<span className="badges"><StatusBadge status={t.status} /><PriorityBadge priority={t.priority} />{t.is_overdue && <OverdueFlag />}</span>}
        actions={canManage && <>
          <button className="btn" onClick={() => setModal("edit")}>Edit</button>
          <button className="btn btn-danger-ghost" onClick={() => setModal("delete")}>Delete</button>
        </>} />
      <ErrorBanner message={actionError} />

      <div className="grid-detail">
        <Card title="Details">
          <p className="prose">{t.description || <span className="muted">No description.</span>}</p>
          <dl className="facts">
            <dt>Project</dt><dd><Link href={`/projects/${t.project.id}`}>{t.project.name}</Link></dd>
            <dt>Assignee</dt><dd>{t.assignee.name}</dd>
            <dt>Created by</dt><dd>{t.created_by.name}</dd>
            <dt>Start date</dt><dd>{formatDate(t.start_date)}</dd>
            <dt>Due date</dt><dd className={t.is_overdue ? "overdue" : ""}>{formatDate(t.due_date)}</dd>
            <dt>Created</dt><dd>{formatDateTime(t.created_at)}</dd>
            <dt>Last updated</dt><dd>{formatDateTime(t.updated_at)}</dd>
          </dl>
        </Card>
        <Card title="Progress">
          {allowed.length === 0 ? (
            <p className="muted">This task is completed. Ask a project manager if it needs to be reopened.</p>
          ) : (
            <>
              <label className="field">
                <span className="field-label">Status</span>
                <select value={t.status} onChange={(e) => setStatus(e.target.value)}>
                  {allowed.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
                </select>
              </label>
              {isDev && t.status === "in_progress" && (
                <button className="btn btn-primary btn-block" onClick={() => setStatus("in_review")}>Submit for review</button>
              )}
              {isDev && t.status === "pending" && (
                <button className="btn btn-primary btn-block" onClick={() => setStatus("in_progress")}>Start working</button>
              )}
              {!isDev && t.status === "in_review" && (
                <button className="btn btn-primary btn-block" onClick={() => setStatus("completed")}>Approve and complete</button>
              )}
              {isDev && <p className="muted small">A project manager marks tasks as completed after review.</p>}
            </>
          )}
        </Card>
      </div>

      <div className="grid-detail">
        <Card title={`Comments${comments.data ? ` (${comments.data.total})` : ""}`}>
          <ErrorBanner message={comments.error} onRetry={comments.reload} />
          {comments.data && comments.data.items.length === 0 && <p className="muted">No comments yet. Share an update or ask a question.</p>}
          <ul className="comments">
            {(comments.data?.items || []).map((c) => (
              <li key={c.id}>
                <Avatar name={c.user.name} />
                <div>
                  <div className="comment-head"><strong>{c.user.name}</strong><RoleBadge role={c.user.role} /><time>{formatDateTime(c.created_at)}</time></div>
                  <p>{c.content}</p>
                </div>
              </li>
            ))}
          </ul>
          <form onSubmit={addComment} className="form" noValidate>
            <label className={`field ${commentError ? "has-error" : ""}`}>
              <span className="field-label">Add a comment</span>
              <textarea rows={3} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={isDev ? "Share a progress update" : "Reply to the team"} />
              {commentError && <span className="field-error">{commentError}</span>}
            </label>
            <div className="form-actions"><button className="btn btn-primary" disabled={busy}>Post comment</button></div>
          </form>
        </Card>
        <Card title="Activity">
          <ErrorBanner message={activity.error} onRetry={activity.reload} />
          {activity.data && activity.data.items.length === 0 ? <EmptyState title="No activity yet" /> : (
            <ul className="timeline">
              {(activity.data?.items || []).map((a) => (
                <li key={a.id}><b>{a.user.name}</b> {a.detail.charAt(0).toLowerCase() + a.detail.slice(1)}<time>{formatDateTime(a.created_at)}</time></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {modal === "edit" && (
        <Modal title="Edit task" wide onClose={() => setModal(null)}>
          <TaskForm task={t} onCancel={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} />
        </Modal>
      )}
      {modal === "delete" && (
        <ConfirmDialog title="Delete task" danger busy={busy} confirmLabel="Delete task" onCancel={() => setModal(null)} onConfirm={remove}
          message={`"${t.title}" and its comments and history will be permanently deleted.`} />
      )}
    </>
  );
}
