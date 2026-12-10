export const STATUS = { pending: "Pending", in_progress: "In progress", in_review: "In review", completed: "Completed" };
export const PRIORITY = { low: "Low", medium: "Medium", high: "High", critical: "Critical" };
export const PROJECT_STATUS = { planning: "Planning", active: "Active", on_hold: "On hold", completed: "Completed" };
export const ROLE = { admin: "Admin", project_manager: "Project manager", developer: "Developer" };

export const STATUS_COLOR = { pending: "#7b8a96", in_progress: "#2b6cb0", in_review: "#c27c0e", completed: "#2f855a" };
export const PRIORITY_COLOR = { low: "#7b8a96", medium: "#2b6cb0", high: "#c4570c", critical: "#b42318" };

export function formatDate(value) {
  if (!value) return "-";
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso) {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
