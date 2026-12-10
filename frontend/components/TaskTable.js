"use client";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { OverdueFlag, PriorityBadge, StatusBadge } from "@/components/ui";

export default function TaskTable({ tasks, showProject = true, showAssignee = true }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>{showProject && <th>Project</th>}{showAssignee && <th>Assignee</th>}
            <th>Priority</th><th>Status</th><th>Due</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id}>
              <td><Link href={`/tasks/${t.id}`} className="row-link">{t.title}</Link></td>
              {showProject && <td><Link href={`/projects/${t.project.id}`}>{t.project.name}</Link></td>}
              {showAssignee && <td>{t.assignee.name}</td>}
              <td><PriorityBadge priority={t.priority} /></td>
              <td><StatusBadge status={t.status} /></td>
              <td className={t.is_overdue ? "overdue" : ""}>{formatDate(t.due_date)} {t.is_overdue && <OverdueFlag />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
