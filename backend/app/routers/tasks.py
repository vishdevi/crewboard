from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..deps import (
    can_manage_task, get_current_user, get_project_or_error, get_task_or_error, require_manager_or_admin, task_scope,
)
from ..exceptions import AppError, Forbidden
from ..models import ActivityLog, Priority, Project, Role, Task, TaskStatus, User
from ..schemas import Page, StatusUpdate, TaskCreate, TaskOut, TaskSort, TaskUpdate, make_page

router = APIRouter(prefix="/api/tasks", tags=["Tasks"])

DEVELOPER_STATUSES = {TaskStatus.pending, TaskStatus.in_progress, TaskStatus.in_review}


def label(value) -> str:
    return value.value.replace("_", " ").title()


def log(db: Session, task: Task, user: User, action: str, detail: str) -> None:
    task.activity.append(ActivityLog(user_id=user.id, action=action, detail=detail))


def _check_assignee(db: Session, project: Project, assignee_id: int) -> User:
    assignee = db.get(User, assignee_id)
    if assignee is None or assignee.role != Role.developer or not assignee.is_active:
        raise AppError("Tasks can only be assigned to active developers.")
    if assignee.id not in {d.id for d in project.developers}:
        raise AppError("Add this developer to the project before assigning tasks to them.")
    return assignee


@router.get("", response_model=Page[TaskOut])
def list_tasks(
    q: str | None = Query(None, description="Search by title"),
    status_: TaskStatus | None = Query(None, alias="status"),
    priority: Priority | None = None,
    project_id: int | None = None,
    assignee_id: int | None = None,
    overdue: bool | None = None,
    sort: TaskSort = "due_date",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conds = [task_scope(user)]  # developers only ever see their own tasks, whatever filters they send
    if q:
        conds.append(Task.title.ilike(f"%{q.strip()}%"))
    if status_:
        conds.append(Task.status == status_)
    if priority:
        conds.append(Task.priority == priority)
    if project_id:
        conds.append(Task.project_id == project_id)
    if assignee_id:
        conds.append(Task.assignee_id == assignee_id)
    if overdue:
        conds.append(and_(Task.status != TaskStatus.completed, Task.due_date < date.today()))

    column = Task.due_date if "due_date" in sort else Task.created_at
    order = column.desc() if sort.startswith("-") else column.asc()
    total = db.scalar(select(func.count(Task.id)).where(*conds))
    tasks = db.scalars(
        select(Task)
        .where(*conds)
        .options(joinedload(Task.project), joinedload(Task.assignee), joinedload(Task.created_by))
        .order_by(order, Task.id)
        .limit(page_size)
        .offset((page - 1) * page_size)
    ).all()
    return make_page(tasks, total, page, page_size)


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(data: TaskCreate, user: User = Depends(require_manager_or_admin), db: Session = Depends(get_db)):
    project = get_project_or_error(db, data.project_id, user, manage=True)
    assignee = _check_assignee(db, project, data.assignee_id)
    task = Task(
        title=data.title.strip(), description=data.description, project=project, assignee=assignee,
        created_by=user, priority=data.priority, status=data.status,
        start_date=data.start_date, due_date=data.due_date,
    )
    db.add(task)
    log(db, task, user, "task_created", f"Created the task and assigned it to {assignee.name}.")
    db.commit()
    return task


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_task_or_error(db, task_id, user)


@router.put("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, data: TaskUpdate, user: User = Depends(require_manager_or_admin), db: Session = Depends(get_db)):
    task = get_task_or_error(db, task_id, user, manage=True)
    start, due = data.start_date or task.start_date, data.due_date or task.due_date
    if due < start:
        raise AppError("Due date must be on or after the start date.")

    changed = []
    if data.assignee_id is not None and data.assignee_id != task.assignee_id:
        new = _check_assignee(db, task.project, data.assignee_id)
        log(db, task, user, "assignee_changed", f"Reassigned from {task.assignee.name} to {new.name}.")
        task.assignee = new
    if data.status is not None and data.status != task.status:
        log(db, task, user, "status_changed", f"Status changed from {label(task.status)} to {label(data.status)}.")
        task.status = data.status
    for field in ("title", "description", "priority", "start_date", "due_date"):
        value = getattr(data, field)
        if value is not None and value != getattr(task, field):
            setattr(task, field, value.strip() if field == "title" else value)
            changed.append(field.replace("_", " "))
    if changed:
        log(db, task, user, "task_updated", f"Updated {', '.join(changed)}.")
    db.commit()
    return task


@router.patch("/{task_id}/status", response_model=TaskOut)
def change_status(task_id: int, data: StatusUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = get_task_or_error(db, task_id, user)  # must at least be allowed to see it
    if not can_manage_task(user, task):
        # Developers work their own tasks and submit them for review; reviewers close them.
        if data.status not in DEVELOPER_STATUSES:
            raise Forbidden("Developers submit work for review. A project manager marks tasks as completed.")
        if task.status == TaskStatus.completed:
            raise Forbidden("This task is completed. Ask a project manager to reopen it.")
    if data.status != task.status:
        log(db, task, user, "status_changed", f"Status changed from {label(task.status)} to {label(data.status)}.")
        task.status = data.status
        db.commit()
    return task


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, user: User = Depends(require_manager_or_admin), db: Session = Depends(get_db)):
    task = get_task_or_error(db, task_id, user, manage=True)
    db.delete(task)
    db.commit()
