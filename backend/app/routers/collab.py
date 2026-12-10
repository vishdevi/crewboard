from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..deps import get_current_user, get_task_or_error, require_admin
from ..models import ActivityLog, Comment, User
from ..schemas import ActivityOut, CommentIn, CommentOut, Page, make_page

router = APIRouter(prefix="/api", tags=["Comments & Activity"])


@router.get("/tasks/{task_id}/comments", response_model=Page[CommentOut])
def list_comments(
    task_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_task_or_error(db, task_id, user)
    total = db.scalar(select(func.count(Comment.id)).where(Comment.task_id == task_id))
    items = db.scalars(
        select(Comment).where(Comment.task_id == task_id).options(joinedload(Comment.user))
        .order_by(Comment.created_at, Comment.id).limit(page_size).offset((page - 1) * page_size)
    ).all()
    return make_page(items, total, page, page_size)


@router.post("/tasks/{task_id}/comments", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
def add_comment(task_id: int, data: CommentIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = get_task_or_error(db, task_id, user)  # assignee, the project's manager, or an admin
    comment = Comment(task_id=task.id, user=user, content=data.content)
    db.add(comment)
    db.commit()
    return comment


@router.get("/tasks/{task_id}/activity", response_model=Page[ActivityOut])
def task_activity(
    task_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_task_or_error(db, task_id, user)
    total = db.scalar(select(func.count(ActivityLog.id)).where(ActivityLog.task_id == task_id))
    items = db.scalars(
        select(ActivityLog).where(ActivityLog.task_id == task_id).options(joinedload(ActivityLog.user))
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(page_size).offset((page - 1) * page_size)
    ).all()
    return make_page(items, total, page, page_size)


@router.get("/activity", response_model=Page[ActivityOut], summary="Global activity feed (admin)")
def global_activity(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total = db.scalar(select(func.count(ActivityLog.id)))
    items = db.scalars(
        select(ActivityLog).options(joinedload(ActivityLog.user))
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(page_size).offset((page - 1) * page_size)
    ).all()
    return make_page(items, total, page, page_size)
