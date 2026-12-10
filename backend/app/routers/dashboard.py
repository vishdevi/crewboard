from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, project_scope, require_manager_or_admin, task_scope
from ..models import Priority, Project, Role, Task, TaskStatus, User

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


def _overdue():
    return and_(Task.status != TaskStatus.completed, Task.due_date < date.today())


def _pct(done: int, total: int) -> float:
    return round(done * 100 / total, 1) if total else 0.0


@router.get("/summary")
def summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Role-aware statistics. Everything is computed from the tables, scoped to what the caller may see."""
    scope = task_scope(user)
    by_status = dict(db.execute(select(Task.status, func.count(Task.id)).where(scope).group_by(Task.status)).all())
    by_priority = dict(db.execute(select(Task.priority, func.count(Task.id)).where(scope).group_by(Task.priority)).all())
    overdue = db.scalar(select(func.count(Task.id)).where(scope, _overdue()))
    total_tasks = sum(by_status.values())
    completed = by_status.get(TaskStatus.completed, 0)

    if user.role == Role.developer:
        total_projects = db.scalar(select(func.count(func.distinct(Task.project_id))).where(scope))
    else:
        total_projects = db.scalar(select(func.count(Project.id)).where(project_scope(user)))

    result = {
        "role": user.role.value,
        "total_projects": total_projects,
        "total_tasks": total_tasks,
        "pending": by_status.get(TaskStatus.pending, 0),
        "in_progress": by_status.get(TaskStatus.in_progress, 0),
        "in_review": by_status.get(TaskStatus.in_review, 0),
        "completed": completed,
        "overdue": overdue,
        "completion_percentage": _pct(completed, total_tasks),
        "tasks_by_status": [{"status": s.value, "count": by_status.get(s, 0)} for s in TaskStatus],
        "tasks_by_priority": [{"priority": p.value, "count": by_priority.get(p, 0)} for p in Priority],
    }
    if user.role == Role.admin:
        result["total_users"] = db.scalar(select(func.count(User.id)))
        result["users_by_role"] = [
            {"role": r.value, "count": c} for r, c in db.execute(select(User.role, func.count(User.id)).group_by(User.role))
        ]
    return result


@router.get("/team-performance")
def team_performance(user: User = Depends(require_manager_or_admin), db: Session = Depends(get_db)):
    """One row per developer who has tasks in the caller's scope."""
    done = func.sum(case((Task.status == TaskStatus.completed, 1), else_=0))
    late = func.sum(case((_overdue(), 1), else_=0))
    rows = db.execute(
        select(User.id, User.name, func.count(Task.id), done, late)
        .join(Task, Task.assignee_id == User.id)
        .where(task_scope(user))
        .group_by(User.id, User.name)
        .order_by(User.name)
    ).all()
    return [
        {"user_id": uid, "name": name, "assigned": total, "completed": int(c or 0), "overdue": int(o or 0),
         "completion_percentage": _pct(int(c or 0), total)}
        for uid, name, total, c, o in rows
    ]


@router.get("/project-progress")
def project_progress(user: User = Depends(require_manager_or_admin), db: Session = Depends(get_db)):
    done = func.sum(case((Task.status == TaskStatus.completed, 1), else_=0))
    rows = db.execute(
        select(Project.id, Project.name, func.count(Task.id), done)
        .outerjoin(Task, Task.project_id == Project.id)
        .where(project_scope(user))
        .group_by(Project.id, Project.name)
        .order_by(Project.name)
    ).all()
    return [
        {"project_id": pid, "name": name, "total": total, "completed": int(c or 0), "percentage": _pct(int(c or 0), total)}
        for pid, name, total, c in rows
    ]
