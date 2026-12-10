"""Authentication + authorization. All access rules live here so routers stay thin."""
from datetime import date
from typing import Callable

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import ColumnElement, or_, select, true
from sqlalchemy.orm import Session, joinedload

from .database import get_db
from .exceptions import Forbidden, NotFound, Unauthorized
from .models import Project, Role, Task, User, project_members
from .security import decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)


def get_current_user(token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    if not token:
        raise Unauthorized("Not authenticated.")
    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError):
        raise Unauthorized("Invalid authentication token.")
    user = db.get(User, user_id)  # role is always read from the DB, never trusted from the token
    if user is None or not user.is_active:
        raise Unauthorized("Account not found or disabled.")
    return user


def require_roles(*roles: Role) -> Callable:
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise Forbidden("You do not have permission to perform this action.")
        return user

    return dependency


require_admin = require_roles(Role.admin)
require_manager_or_admin = require_roles(Role.admin, Role.project_manager)


# ---------- query scopes: what rows may this user see at all? ----------
def project_scope(user: User) -> ColumnElement[bool]:
    if user.role == Role.admin:
        return true()
    if user.role == Role.project_manager:
        return Project.manager_id == user.id
    member_of = select(project_members.c.project_id).where(project_members.c.user_id == user.id)
    has_task = select(Task.project_id).where(Task.assignee_id == user.id)
    return or_(Project.id.in_(member_of), Project.id.in_(has_task))


def task_scope(user: User) -> ColumnElement[bool]:
    if user.role == Role.admin:
        return true()
    if user.role == Role.project_manager:
        return Task.project_id.in_(select(Project.id).where(Project.manager_id == user.id))
    return Task.assignee_id == user.id


# ---------- object-level checks (stop ID tampering) ----------
def can_manage_project(user: User, project: Project) -> bool:
    return user.role == Role.admin or (user.role == Role.project_manager and project.manager_id == user.id)


def can_view_project(user: User, project: Project) -> bool:
    if can_manage_project(user, project):
        return True
    return user.role == Role.developer and (
        any(d.id == user.id for d in project.developers) or any(t.assignee_id == user.id for t in project.tasks)
    )


def can_view_task(user: User, task: Task) -> bool:
    if user.role == Role.admin:
        return True
    if user.role == Role.project_manager:
        return task.project.manager_id == user.id
    return task.assignee_id == user.id


def can_manage_task(user: User, task: Task) -> bool:
    return can_manage_project(user, task.project)


def get_project_or_error(db: Session, project_id: int, user: User, manage: bool = False) -> Project:
    project = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(joinedload(Project.manager))
    )
    if project is None:
        raise NotFound("Project not found.")
    allowed = can_manage_project(user, project) if manage else can_view_project(user, project)
    if not allowed:
        raise Forbidden("You do not have access to this project.")
    return project


def get_task_or_error(db: Session, task_id: int, user: User, manage: bool = False) -> Task:
    task = db.scalar(
        select(Task)
        .where(Task.id == task_id)
        .options(joinedload(Task.project).joinedload(Project.manager), joinedload(Task.assignee), joinedload(Task.created_by))
    )
    if task is None:
        raise NotFound("Task not found.")
    allowed = can_manage_task(user, task) if manage else can_view_task(user, task)
    if not allowed:
        raise Forbidden("You do not have access to this task.")
    return task


def today() -> date:
    return date.today()
