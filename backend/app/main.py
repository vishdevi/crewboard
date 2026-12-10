import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from .config import settings
from .database import Base, SessionLocal, engine
from .exceptions import register_exception_handlers
from .models import Role, User
from .routers import auth, collab, dashboard, projects, tasks, users
from .security import hash_password

logging.basicConfig(level=logging.INFO)


def seed_admin() -> None:
    with SessionLocal() as db:
        email = settings.ADMIN_EMAIL.lower()
        if db.scalar(select(User.id).where(User.email == email)) is None:
            db.add(User(name=settings.ADMIN_NAME, email=email, role=Role.admin,
                        hashed_password=hash_password(settings.ADMIN_PASSWORD)))
            db.commit()
            logging.getLogger("crewboard").info("Created initial admin account %s", email)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    seed_admin()
    yield


app = FastAPI(
    title="Crewboard API",
    version="1.0.0",
    description="Project and team management API with JWT auth and role-based access control "
                "(admin, project_manager, developer).",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.FRONTEND_URL.split(",") if o.strip()],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
register_exception_handlers(app)

for module in (auth, users, projects, tasks, collab, dashboard):
    app.include_router(module.router)


@app.get("/health", tags=["Health"])
def health():
    return {"status": "ok"}
