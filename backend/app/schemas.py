import math
import re
from datetime import date, datetime, timezone
from typing import Annotated, Generic, Literal, Optional, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PlainSerializer, field_validator, model_validator

from .models import Priority, ProjectStatus, Role, TaskStatus


def _utc_iso(value: datetime) -> str:
    # SQLite returns naive datetimes; everything we store is UTC.
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


UTCDateTime = Annotated[datetime, PlainSerializer(_utc_iso, return_type=str)]
T = TypeVar("T")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    pages: int


def make_page(items: list, total: int, page: int, page_size: int) -> dict:
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, math.ceil(total / page_size)),
    }


# ---------- users / auth ----------
def _check_password(v: str) -> str:
    if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
        raise ValueError("Password must contain at least one letter and one number")
    return v


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    _pw = field_validator("password")(_check_password)

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class UserBrief(ORM):
    id: int
    name: str
    email: str
    role: Role


class UserOut(UserBrief):
    is_active: bool
    created_at: UTCDateTime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(RegisterIn):
    role: Role = Role.developer


class UserUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    role: Optional[Role] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def _pw(cls, v):
        return v if v is None else _check_password(v)


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    current_password: Optional[str] = Field(default=None, max_length=72)
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v):
        return v if v is None else _check_password(v)


# ---------- projects ----------
class ProjectBrief(ORM):
    id: int
    name: str


class _ProjectDates(BaseModel):
    @model_validator(mode="after")
    def _dates(self):
        s, e = getattr(self, "start_date", None), getattr(self, "end_date", None)
        if s and e and e < s:
            raise ValueError("End date must be on or after the start date")
        return self


class ProjectCreate(_ProjectDates):
    name: str = Field(min_length=3, max_length=150)
    description: str = Field(default="", max_length=5000)
    status: ProjectStatus = ProjectStatus.planning
    start_date: date
    end_date: date
    manager_id: Optional[int] = None
    developer_ids: list[int] = Field(default_factory=list)


class ProjectUpdate(_ProjectDates):
    name: Optional[str] = Field(default=None, min_length=3, max_length=150)
    description: Optional[str] = Field(default=None, max_length=5000)
    status: Optional[ProjectStatus] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    manager_id: Optional[int] = None
    developer_ids: Optional[list[int]] = None


class ProjectOut(ORM):
    id: int
    name: str
    description: str
    status: ProjectStatus
    start_date: date
    end_date: date
    manager: Optional[UserBrief]
    developers: list[UserBrief]
    task_count: int = 0
    completed_task_count: int = 0
    created_at: UTCDateTime
    updated_at: UTCDateTime


# ---------- tasks ----------
class _TaskDates(BaseModel):
    @model_validator(mode="after")
    def _dates(self):
        s, d = getattr(self, "start_date", None), getattr(self, "due_date", None)
        if s and d and d < s:
            raise ValueError("Due date must be on or after the start date")
        return self


class TaskCreate(_TaskDates):
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(default="", max_length=5000)
    project_id: int
    assignee_id: int
    priority: Priority = Priority.medium
    status: TaskStatus = TaskStatus.pending
    start_date: date = Field(default_factory=date.today)
    due_date: date


class TaskUpdate(_TaskDates):
    title: Optional[str] = Field(default=None, min_length=3, max_length=200)
    description: Optional[str] = Field(default=None, max_length=5000)
    assignee_id: Optional[int] = None
    priority: Optional[Priority] = None
    status: Optional[TaskStatus] = None
    start_date: Optional[date] = None
    due_date: Optional[date] = None


class StatusUpdate(BaseModel):
    status: TaskStatus


class TaskOut(ORM):
    id: int
    title: str
    description: str
    priority: Priority
    status: TaskStatus
    start_date: date
    due_date: date
    is_overdue: bool
    project: ProjectBrief
    assignee: UserBrief
    created_by: UserBrief
    created_at: UTCDateTime
    updated_at: UTCDateTime


# ---------- comments / activity ----------
class CommentIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Comment cannot be empty")
        return v


class CommentOut(ORM):
    id: int
    task_id: int
    content: str
    user: UserBrief
    created_at: UTCDateTime


class ActivityOut(ORM):
    id: int
    task_id: int
    action: str
    detail: str
    user: UserBrief
    created_at: UTCDateTime


TaskSort = Literal["due_date", "-due_date", "created_at", "-created_at"]
