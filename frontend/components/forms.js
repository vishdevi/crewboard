"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { PRIORITY, PROJECT_STATUS, ROLE, STATUS, todayISO } from "@/lib/format";
import { ErrorBanner, Field, Spinner } from "@/components/ui";

/** Shared submit logic: runs `save`, surfaces server-side field errors next to the inputs. */
function useSubmit(validate, save) {
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e, values) => {
    e.preventDefault();
    const local = validate(values);
    setErrors(local);
    setFormError("");
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await save(values);
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return { errors, formError, busy, submit };
}

const FormActions = ({ busy, onCancel, label }) => (
  <div className="form-actions">
    <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving..." : label}</button>
  </div>
);

/* ---------------- Project ---------------- */
export function ProjectForm({ project, onSaved, onCancel }) {
  const [v, setV] = useState({
    name: project?.name || "", description: project?.description || "", status: project?.status || "planning",
    start_date: project?.start_date || todayISO(), end_date: project?.end_date || "",
    manager_id: project?.manager?.id ? String(project.manager.id) : "",
    developer_ids: (project?.developers || []).map((d) => d.id),
  });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const managers = useFetch(() => api.get("/api/users", { role: "project_manager", is_active: true, page_size: 100 }), []);
  const devs = useFetch(() => api.get("/api/users", { role: "developer", is_active: true, page_size: 100 }), []);

  const { errors, formError, busy, submit } = useSubmit(
    (x) => {
      const e = {};
      if (x.name.trim().length < 3) e.name = "Enter at least 3 characters.";
      if (!x.start_date) e.start_date = "Choose a start date.";
      if (!x.end_date) e.end_date = "Choose an end date.";
      else if (x.start_date && x.end_date < x.start_date) e.end_date = "End date can't be before the start date.";
      if (!x.manager_id) e.manager_id = "Assign a project manager.";
      return e;
    },
    async (x) => {
      const body = { ...x, manager_id: Number(x.manager_id) };
      const saved = project ? await api.put(`/api/projects/${project.id}`, body) : await api.post("/api/projects", body);
      onSaved(saved);
    }
  );
  const toggleDev = (id) =>
    setV({ ...v, developer_ids: v.developer_ids.includes(id) ? v.developer_ids.filter((d) => d !== id) : [...v.developer_ids, id] });

  return (
    <form onSubmit={(e) => submit(e, v)} noValidate className="form">
      <ErrorBanner message={formError} />
      <Field label="Project name" error={errors.name}><input value={v.name} onChange={set("name")} maxLength={150} autoFocus /></Field>
      <Field label="Description" error={errors.description}><textarea rows={3} value={v.description} onChange={set("description")} /></Field>
      <div className="grid-2">
        <Field label="Start date" error={errors.start_date}><input type="date" value={v.start_date} onChange={set("start_date")} /></Field>
        <Field label="End date" error={errors.end_date}><input type="date" value={v.end_date} min={v.start_date} onChange={set("end_date")} /></Field>
      </div>
      <div className="grid-2">
        <Field label="Status" error={errors.status}>
          <select value={v.status} onChange={set("status")}>
            {Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Project manager" error={errors.manager_id}>
          <select value={v.manager_id} onChange={set("manager_id")}>
            <option value="">Select a manager</option>
            {(managers.data?.items || []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      </div>
      <fieldset className="field">
        <legend className="field-label">Developers on this project</legend>
        {devs.loading ? <Spinner /> : (devs.data?.items || []).length === 0 ? (
          <p className="muted">No developers yet. Add developers from the Users page first.</p>
        ) : (
          <div className="check-list">
            {devs.data.items.map((d) => (
              <label key={d.id} className="check">
                <input type="checkbox" checked={v.developer_ids.includes(d.id)} onChange={() => toggleDev(d.id)} />
                {d.name}
              </label>
            ))}
          </div>
        )}
        {errors.developer_ids && <span className="field-error">{errors.developer_ids}</span>}
      </fieldset>
      <FormActions busy={busy} onCancel={onCancel} label={project ? "Save changes" : "Create project"} />
    </form>
  );
}

/* ---------------- Task ---------------- */
export function TaskForm({ task, defaultProjectId, onSaved, onCancel }) {
  const projects = useFetch(() => api.get("/api/projects", { page_size: 100 }), []);
  const [v, setV] = useState({
    project_id: String(task?.project?.id || defaultProjectId || ""),
    assignee_id: task?.assignee?.id ? String(task.assignee.id) : "",
    title: task?.title || "", description: task?.description || "",
    priority: task?.priority || "medium", status: task?.status || "pending",
    start_date: task?.start_date || todayISO(), due_date: task?.due_date || "",
  });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const project = (projects.data?.items || []).find((p) => String(p.id) === v.project_id);
  const developers = project?.developers || (task ? [task.assignee] : []);

  const { errors, formError, busy, submit } = useSubmit(
    (x) => {
      const e = {};
      if (x.title.trim().length < 3) e.title = "Enter at least 3 characters.";
      if (!x.project_id) e.project_id = "Choose a project.";
      if (!x.assignee_id) e.assignee_id = "Choose a developer.";
      if (!x.start_date) e.start_date = "Choose a start date.";
      if (!x.due_date) e.due_date = "Choose a due date.";
      else if (x.start_date && x.due_date < x.start_date) e.due_date = "Due date can't be before the start date.";
      return e;
    },
    async (x) => {
      const body = { ...x, project_id: Number(x.project_id), assignee_id: Number(x.assignee_id) };
      const saved = task
        ? await api.put(`/api/tasks/${task.id}`, (({ project_id, ...rest }) => rest)(body))
        : await api.post("/api/tasks", body);
      onSaved(saved);
    }
  );

  return (
    <form onSubmit={(e) => submit(e, v)} noValidate className="form">
      <ErrorBanner message={formError} />
      <ErrorBanner message={projects.error} onRetry={projects.reload} />
      <Field label="Title" error={errors.title}><input value={v.title} onChange={set("title")} maxLength={200} autoFocus /></Field>
      <Field label="Description" error={errors.description}><textarea rows={3} value={v.description} onChange={set("description")} /></Field>
      <div className="grid-2">
        <Field label="Project" error={errors.project_id}>
          <select value={v.project_id} disabled={!!task} onChange={(e) => setV({ ...v, project_id: e.target.value, assignee_id: "" })}>
            <option value="">{projects.loading ? "Loading projects..." : "Select a project"}</option>
            {(projects.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Assign to" error={errors.assignee_id} hint={project && developers.length === 0 ? "This project has no developers yet." : undefined}>
          <select value={v.assignee_id} onChange={set("assignee_id")} disabled={!v.project_id}>
            <option value="">Select a developer</option>
            {developers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Priority" error={errors.priority}>
          <select value={v.priority} onChange={set("priority")}>
            {Object.entries(PRIORITY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Status" error={errors.status}>
          <select value={v.status} onChange={set("status")}>
            {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Start date" error={errors.start_date}><input type="date" value={v.start_date} onChange={set("start_date")} /></Field>
        <Field label="Due date" error={errors.due_date}><input type="date" value={v.due_date} min={v.start_date} onChange={set("due_date")} /></Field>
      </div>
      <FormActions busy={busy} onCancel={onCancel} label={task ? "Save changes" : "Create task"} />
    </form>
  );
}

/* ---------------- User ---------------- */
export function UserForm({ user, onSaved, onCancel }) {
  const [v, setV] = useState({
    name: user?.name || "", email: user?.email || "", role: user?.role || "developer",
    password: "", is_active: user?.is_active ?? true,
  });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const { errors, formError, busy, submit } = useSubmit(
    (x) => {
      const e = {};
      if (x.name.trim().length < 2) e.name = "Enter at least 2 characters.";
      if (!/^\S+@\S+\.\S+$/.test(x.email)) e.email = "Enter a valid email address.";
      if (!user && !x.password) e.password = "Set an initial password.";
      if (x.password && (x.password.length < 8 || !/[A-Za-z]/.test(x.password) || !/\d/.test(x.password)))
        e.password = "Use 8+ characters with at least one letter and one number.";
      return e;
    },
    async (x) => {
      const body = { name: x.name, email: x.email, role: x.role };
      if (x.password) body.password = x.password;
      if (user) body.is_active = x.is_active;
      onSaved(user ? await api.put(`/api/users/${user.id}`, body) : await api.post("/api/users", body));
    }
  );
  return (
    <form onSubmit={(e) => submit(e, v)} noValidate className="form">
      <ErrorBanner message={formError} />
      <Field label="Full name" error={errors.name}><input value={v.name} onChange={set("name")} autoFocus /></Field>
      <Field label="Email" error={errors.email}><input type="email" value={v.email} onChange={set("email")} /></Field>
      <div className="grid-2">
        <Field label="Role" error={errors.role}>
          <select value={v.role} onChange={set("role")}>
            {Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label={user ? "New password" : "Password"} error={errors.password} hint={user ? "Leave blank to keep the current password." : undefined}>
          <input type="password" value={v.password} onChange={set("password")} autoComplete="new-password" />
        </Field>
      </div>
      {user && (
        <label className="check">
          <input type="checkbox" checked={v.is_active} onChange={(e) => setV({ ...v, is_active: e.target.checked })} />
          Account is active
        </label>
      )}
      <FormActions busy={busy} onCancel={onCancel} label={user ? "Save changes" : "Create user"} />
    </form>
  );
}
