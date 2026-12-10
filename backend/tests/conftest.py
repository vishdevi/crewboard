import os

# Must be set before the app is imported: tests run against an in-memory SQLite database.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["BCRYPT_ROUNDS"] = "4"  # fast hashing for tests
os.environ["SECRET_KEY"] = "test-secret-key-only-for-pytest-0123456789"

from datetime import date, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Role, User  # noqa: E402
from app.security import hash_password  # noqa: E402

PASSWORD = "Passw0rd!x"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture
def client():
    return TestClient(app)


def make_user(name: str, email: str, role: Role) -> int:
    with SessionLocal() as db:
        user = User(name=name, email=email, role=role, hashed_password=hash_password(PASSWORD))
        db.add(user)
        db.commit()
        return user.id


def login(client: TestClient, email: str) -> dict:
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture
def world(client):
    """An admin, a PM, two developers, a project they all belong to, and one task for dev1."""
    ids = {
        "admin": make_user("Ada Admin", "admin@test.io", Role.admin),
        "pm": make_user("Priya Manager", "pm@test.io", Role.project_manager),
        "pm2": make_user("Other Manager", "pm2@test.io", Role.project_manager),
        "dev1": make_user("Dev One", "dev1@test.io", Role.developer),
        "dev2": make_user("Dev Two", "dev2@test.io", Role.developer),
    }
    h = {k: login(client, f"{k}@test.io") for k in ids}
    project = client.post("/api/projects", headers=h["admin"], json={
        "name": "Website revamp", "start_date": str(date.today()),
        "end_date": str(date.today() + timedelta(days=60)),
        "manager_id": ids["pm"], "developer_ids": [ids["dev1"], ids["dev2"]],
    })
    assert project.status_code == 201, project.text
    task = client.post("/api/tasks", headers=h["pm"], json={
        "title": "Build login page", "project_id": project.json()["id"], "assignee_id": ids["dev1"],
        "priority": "high", "due_date": str(date.today() + timedelta(days=5)),
    })
    assert task.status_code == 201, task.text
    return {"ids": ids, "h": h, "project": project.json(), "task": task.json()}
