from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_admin, require_manager_or_admin
from ..exceptions import AppError, Conflict, NotFound
from ..models import Role, User
from ..schemas import Page, UserCreate, UserOut, UserUpdate, make_page
from ..security import hash_password

router = APIRouter(prefix="/api/users", tags=["Users"])


@router.get("", response_model=Page[UserOut])
def list_users(
    q: str | None = None,
    role: Role | None = None,
    is_active: bool | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
):
    """Admins see everyone. Project managers only get active developers (to staff their projects)."""
    conds = []
    if user.role == Role.project_manager:
        conds += [User.role == Role.developer, User.is_active.is_(True)]
    else:
        if role:
            conds.append(User.role == role)
        if is_active is not None:
            conds.append(User.is_active == is_active)
    if q:
        like = f"%{q.strip()}%"
        conds.append(or_(User.name.ilike(like), User.email.ilike(like)))
    total = db.scalar(select(func.count(User.id)).where(*conds))
    items = db.scalars(
        select(User).where(*conds).order_by(User.name).limit(page_size).offset((page - 1) * page_size)
    ).all()
    return make_page(items, total, page, page_size)


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(data: UserCreate, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise Conflict("An account with this email already exists.")
    user = User(name=data.name, email=email, hashed_password=hash_password(data.password), role=data.role)
    db.add(user)
    db.commit()
    return user


def _get_user(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found.")
    return user


@router.get("/{user_id}", response_model=UserOut)
def get_user(user_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _get_user(db, user_id)


@router.put("/{user_id}", response_model=UserOut)
def update_user(user_id: int, data: UserUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    if user.id == admin.id and (data.role not in (None, Role.admin) or data.is_active is False):
        raise AppError("You cannot demote or deactivate your own account.")
    if data.email and data.email.lower() != user.email:
        if db.scalar(select(User.id).where(User.email == data.email.lower())):
            raise Conflict("An account with this email already exists.")
        user.email = data.email.lower()
    for field in ("name", "role", "is_active"):
        value = getattr(data, field)
        if value is not None:
            setattr(user, field, value)
    if data.password:
        user.hashed_password = hash_password(data.password)
    db.commit()
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def deactivate_user(user_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Soft delete: the account is disabled but its tasks, comments and history are preserved."""
    user = _get_user(db, user_id)
    if user.id == admin.id:
        raise AppError("You cannot deactivate your own account.")
    user.is_active = False
    db.commit()
