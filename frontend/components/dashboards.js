"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { PRIORITY, PRIORITY_COLOR, STATUS, STATUS_COLOR, formatDate, formatDateTime } from "@/lib/format";
import {
  Card, EmptyState, ErrorBanner, OverdueFlag, PageHeader, PageLoader, PriorityBadge, ProgressBar, StatCard, StatusBadge, StatusBar,
} from "@/components/ui";

function Stats({ s, extra }) {
  return (
    <div className="stats">
      <StatCard label="Projects" value={s.total_projects} />
      <StatCard label="Assigned tasks" value={s.total_tasks} />
      <StatCard label="Pending" value={s.pending} />
      <StatCard label="In progress" value={s.in_progress} />
      <StatCard label="Completed" value={s.completed} tone="good" />
      <StatCard label="Overdue" value={s.overdue} tone={s.overdue ? "bad" : undefined} />
      <StatCard label="Completion" value={`${s.completion_percentage}%`} tone="accent" />
      {extra}
    </div>
  );
}

function StatusChart({ data }) {
  const rows = data.map((d) => ({ name: STATUS[d.status], value: d.count, key: d.status }));
  const empty = rows.every((r) => r.value === 0);
  return (
    <Card title="Tasks by status">
      {empty ? <p className="muted">No tasks yet.</p> : (
        <div className="chart">
          <ResponsiveContainer>
            <PieChart>
              <Pie data={rows.filter((r) => r.value)} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2}>
                {rows.filter((r) => r.value).map((r) => <Cell key={r.key} fill={STATUS_COLOR[r.key]} />)}
              </Pie>
              <Tooltip /><Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

function PriorityChart({ data }) {
  const rows = data.map((d) => ({ name: PRIORITY[d.priority], count: d.count, key: d.priority }));
  return (
    <Card title="Tasks by priority">
      <div className="chart">
        <ResponsiveContainer>
          <BarChart data={rows}>
            <CartesianGrid vertical={false} stroke="#e3e9ed" />
            <XAxis dataKey="name" tickLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
            <Tooltip cursor={{ fill: "#f1f5f7" }} />
            <Bar dataKey="count" name="Tasks" radius={[4, 4, 0, 0]}>
              {rows.map((r) => <Cell key={r.key} fill={PRIORITY_COLOR[r.key]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function TeamChart({ data }) {
  return (
    <Card title="Team performance">
      {data.length === 0 ? <p className="muted">Assign tasks to see how the team is doing.</p> : (
        <div className="chart">
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid vertical={false} stroke="#e3e9ed" />
              <XAxis dataKey="name" tickLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
              <Tooltip cursor={{ fill: "#f1f5f7" }} /><Legend />
              <Bar dataKey="assigned" name="Assigned" fill="#9db4c0" radius={[4, 4, 0, 0]} />
              <Bar dataKey="completed" name="Completed" fill="#2f855a" radius={[4, 4, 0, 0]} />
              <Bar dataKey="overdue" name="Overdue" fill="#b42318" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

function ProjectProgress({ data }) {
  return (
    <Card title="Project progress">
      {data.length === 0 ? <p className="muted">No projects yet.</p> : (
        <ul className="progress-list">
          {data.map((p) => (
            <li key={p.project_id}>
              <div className="row-between">
                <Link href={`/projects/${p.project_id}`}>{p.name}</Link>
                <span className="muted">{p.completed}/{p.total} tasks · {p.percentage}%</span>
              </div>
              <ProgressBar value={p.percentage} label={`${p.name} progress`} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function useDashboard(extra = []) {
  return useFetch(async () => {
    const [summary, ...rest] = await Promise.all([api.get("/api/dashboard/summary"), ...extra.map((f) => f())]);
    return { summary, rest };
  }, []);
}

function Frame({ title, subtitle, state, children }) {
  if (state.loading && !state.data) return <PageLoader />;
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <ErrorBanner message={state.error} onRetry={state.reload} />
      {state.data && children(state.data)}
    </>
  );
}

export function AdminDashboard({ user }) {
  const state = useDashboard([
    () => api.get("/api/dashboard/team-performance"),
    () => api.get("/api/dashboard/project-progress"),
    () => api.get("/api/activity", { page_size: 8 }),
  ]);
  return (
    <Frame title={`Welcome back, ${user.name.split(" ")[0]}`} subtitle="Everything across all projects and teams." state={state}>
      {({ summary, rest: [team, projects, activity] }) => (
        <>
          <Card><StatusBar data={summary.tasks_by_status} /></Card>
          <Stats s={summary} extra={<StatCard label="Users" value={summary.total_users} />} />
          <div className="grid-charts">
            <StatusChart data={summary.tasks_by_status} />
            <PriorityChart data={summary.tasks_by_priority} />
            <TeamChart data={team} />
            <ProjectProgress data={projects} />
          </div>
          <Card title="Recent activity">
            {activity.items.length === 0 ? <p className="muted">Nothing has happened yet.</p> : (
              <ul className="timeline">
                {activity.items.map((a) => (
                  <li key={a.id}>
                    <b>{a.user.name}</b> <Link href={`/tasks/${a.task_id}`}>{a.detail}</Link>
                    <time>{formatDateTime(a.created_at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </Frame>
  );
}

export function ManagerDashboard({ user }) {
  const state = useDashboard([
    () => api.get("/api/dashboard/team-performance"),
    () => api.get("/api/dashboard/project-progress"),
    () => api.get("/api/tasks", { status: "in_review", sort: "due_date", page_size: 5 }),
  ]);
  return (
    <Frame title={`Welcome back, ${user.name.split(" ")[0]}`} subtitle="Your projects, your team and the work waiting for review." state={state}>
      {({ summary, rest: [team, projects, review] }) => (
        <>
          <Card><StatusBar data={summary.tasks_by_status} /></Card>
          <Stats s={summary} />
          <div className="grid-charts">
            <StatusChart data={summary.tasks_by_status} />
            <TeamChart data={team} />
            <ProjectProgress data={projects} />
            <Card title="Waiting for your review">
              {review.items.length === 0 ? <p className="muted">No tasks are waiting for review.</p> : (
                <ul className="task-list">
                  {review.items.map((t) => (
                    <li key={t.id}>
                      <Link href={`/tasks/${t.id}`}>{t.title}</Link>
                      <span className="muted">{t.assignee.name} · due {formatDate(t.due_date)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </Frame>
  );
}

export function DeveloperDashboard({ user }) {
  const state = useDashboard([() => api.get("/api/tasks", { sort: "due_date", page_size: 30 })]);
  return (
    <Frame title={`Welcome back, ${user.name.split(" ")[0]}`} subtitle="Your tasks and personal statistics." state={state}>
      {({ summary, rest: [tasks] }) => {
        const upcoming = tasks.items.filter((t) => t.status !== "completed").slice(0, 6);
        return (
          <>
            <Card><StatusBar data={summary.tasks_by_status} /></Card>
            <Stats s={summary} />
            <div className="grid-charts">
              <StatusChart data={summary.tasks_by_status} />
              <PriorityChart data={summary.tasks_by_priority} />
              <Card title="Up next" className="span-2" actions={<Link href="/tasks">All tasks</Link>}>
                {upcoming.length === 0 ? (
                  <EmptyState title="You're all caught up" hint="New tasks assigned to you will show up here." />
                ) : (
                  <ul className="task-list">
                    {upcoming.map((t) => (
                      <li key={t.id}>
                        <div><Link href={`/tasks/${t.id}`}>{t.title}</Link><div className="muted">{t.project.name} · due {formatDate(t.due_date)}</div></div>
                        <div className="badges">{t.is_overdue && <OverdueFlag />}<PriorityBadge priority={t.priority} /><StatusBadge status={t.status} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        );
      }}
    </Frame>
  );
}
