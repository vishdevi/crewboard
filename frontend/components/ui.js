"use client";
import { useEffect } from "react";
import { PRIORITY, PRIORITY_COLOR, PROJECT_STATUS, ROLE, STATUS, STATUS_COLOR, initials } from "@/lib/format";

export function Spinner({ label = "Loading" }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function PageLoader() {
  return <div className="page-loader"><Spinner /></div>;
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="banner banner-error" role="alert">
      <span>{message}</span>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ title, hint, action }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel = "Confirm", danger, busy, onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{message}</p>
      <div className="form-actions">
        <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={busy}>
          {busy ? "Working..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Pagination({ page, pages, total, onChange }) {
  if (!total) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="muted">{total} result{total === 1 ? "" : "s"}</span>
      <div>
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
        <span className="page-count">Page {page} of {pages}</span>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
      </div>
    </nav>
  );
}

export function Field({ label, error, hint, children }) {
  return (
    <label className={`field ${error ? "has-error" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function Chip({ color, children }) {
  return <span className="chip" style={{ "--chip": color }}>{children}</span>;
}
export const StatusBadge = ({ status }) => <Chip color={STATUS_COLOR[status]}>{STATUS[status]}</Chip>;
export const PriorityBadge = ({ priority }) => <Chip color={PRIORITY_COLOR[priority]}>{PRIORITY[priority]}</Chip>;
export const ProjectStatusBadge = ({ status }) => (
  <Chip color={{ planning: "#7b8a96", active: "#2b6cb0", on_hold: "#c27c0e", completed: "#2f855a" }[status]}>
    {PROJECT_STATUS[status]}
  </Chip>
);
export const RoleBadge = ({ role }) => (
  <Chip color={{ admin: "#6b46c1", project_manager: "#0b7285", developer: "#4a5568" }[role]}>{ROLE[role]}</Chip>
);
export const OverdueFlag = () => <Chip color="#b42318">Overdue</Chip>;

export function Avatar({ name }) {
  return <span className="avatar" aria-hidden="true">{initials(name)}</span>;
}

export function ProgressBar({ value, label }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

/** Signature element: task status as proportional segments of one bar. */
export function StatusBar({ data }) {
  const total = data.reduce((n, d) => n + d.count, 0);
  return (
    <div>
      <div className="status-bar" aria-hidden="true">
        {total === 0 && <span className="status-bar-empty" />}
        {data.map((d) => d.count > 0 && (
          <span key={d.status} style={{ flexGrow: d.count, background: STATUS_COLOR[d.status] }} title={`${STATUS[d.status]}: ${d.count}`} />
        ))}
      </div>
      <ul className="legend">
        {data.map((d) => (
          <li key={d.status}><i style={{ background: STATUS_COLOR[d.status] }} />{STATUS[d.status]} <b>{d.count}</b></li>
        ))}
      </ul>
    </div>
  );
}

export function StatCard({ label, value, tone, hint }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ""}`}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

export function Card({ title, actions, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head"><h2>{title}</h2>{actions}</div>
      )}
      {children}
    </section>
  );
}
