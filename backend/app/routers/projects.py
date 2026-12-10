from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from ..database import get_db
from ..deps import get_current_user, get_project_or_error, project_scope, require_admin
from ..exceptions import AppError
from ..models import Project, ProjectStatus, Role, Task, TaskStatus, User
from ..schemas import Page, ProjectCreate, ProjectOut, ProjectUpdate, make_page

router = APIRouter(prefix="/api/projects", tags=["Projects"])


def _counts(db: Session, project_ids: list[int]) -> dict[int, tuple[int, int]]:
    if not project_ids:
        return {}
    done = func.sum(case((Task.status == TaskStatus.completed, 1), else_=0))
    rows = db.execute(
        select(Task.project_id, func.count(Task.id), done).where(Task.project_id.in_(project_ids)).group_by(Task.project_id)
    ).all()
    return {pid: (total, int(completed or 0)) for pid, total, completed in rows}


def _serialize(projects: list[Project], counts: dict[int, tuple[int, int]]) -> list[ProjectOut]:
    out = []
    for p in projects:
        item = ProjectOut.model_validate(p)
        item.task_count, item.completed_task_count = counts.get(p.id, (0, 0))
        out.append(item)
    return out


def _resolve_people(db: Session, manager_id: int | None, developer_ids: list[int] | None):
    manager = None
    if manager_id is not None:
        manager = db.get(User, manager_id)
        if manager is None or manager.role != Role.project_manager or not manager.is_active:
            raise AppError("Selected manager must be an active project manager.")
    developers = None
    if developer_ids is not None:
        ids = set(developer_ids)
        developers = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
        if len(developers) != len(ids) or any(d.role != Role.developer or not d.is_active for d in developers):
            raise AppError("All selected team members must be active developers.")
    return manager, developers


@router.get("", response_model=Page[ProjectOut])
def list_projects(
    q: str | None = None,
    status_: ProjectStatus | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conds = [project_scope(user)]
    if q:
        conds.append(Project.name.ilike(f"%{q.strip()}%"))
    if status_:
        conds.append(Project.status == status_)
    total = db.scalar(select(func.count(Project.id)).where(*conds))
    projects = db.scalars(
        select(Project)
        .where(*conds)
        .options(joinedload(Project.manager), selectinload(Project.developers))
        .order_by(Project.created_at.desc(), Project.id.desc())
        .limit(page_size)
        .offset((page - 1) * page_size)
    ).all()
    return make_page(_serialize(projects, _counts(db, [p.id for p in projects])), total, page, page_size)


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(data: ProjectCreate, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    manager, developers = _resolve_people(db, data.manager_id, data.developer_ids)
    project = Project(
        name=data.name.strip(), description=data.description, status=data.status,
        start_date=data.start_date, end_date=data.end_date, manager=manager, developers=developers or [],
    )
    db.add(project)
    db.commit()
    return _serialize([project], {})[0]


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = get_project_or_error(db, project_id, user)
    return _serialize([project], _counts(db, [project.id]))[0]


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(project_id: int, data: ProjectUpdate, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    project = get_project_or_error(db, project_id, user, manage=True)
    manager, developers = _resolve_people(db, data.manager_id, data.developer_ids)
    start = data.start_date or project.start_date
    end = data.end_date or project.end_date
    if end < start:
        raise AppError("End date must be on or after the start date.")
    for field in ("name", "description", "status", "start_date", "end_date"):
        value = getattr(data, field)
        if value is not None:
            setattr(project, field, value.strip() if field == "name" else value)
    if manager is not None:
        project.manager = manager
    if developers is not None:
        project.developers = developers
    db.commit()
    return _serialize([project], _counts(db, [project.id]))[0]


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    project = get_project_or_error(db, project_id, user, manage=True)
    db.delete(project)  # tasks, comments and activity cascade
    db.commit()
