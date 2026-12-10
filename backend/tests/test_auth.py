from tests.conftest import PASSWORD, make_user
from app.models import Role


def test_register_creates_developer_and_hides_password(client):
    # Even if a client tries to sneak in a role, public sign-up only ever creates developers.
    res = client.post("/api/auth/register", json={
        "name": "New Dev", "email": "New@Dev.io", "password": PASSWORD, "role": "admin"})
    assert res.status_code == 201
    body = res.json()
    assert body["role"] == "developer" and body["email"] == "new@dev.io"
    assert "password" not in body and "hashed_password" not in body


def test_register_duplicate_email_conflicts(client):
    payload = {"name": "Dup User", "email": "dup@dev.io", "password": PASSWORD}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    res = client.post("/api/auth/register", json=payload)
    assert res.status_code == 409 and res.json()["code"] == "conflict"


def test_register_rejects_invalid_input(client):
    res = client.post("/api/auth/register", json={"name": "A", "email": "not-an-email", "password": "short"})
    assert res.status_code == 422
    fields = {e["field"] for e in res.json()["errors"]}
    assert {"name", "email", "password"} <= fields


def test_login_success_and_me(client):
    make_user("Dev", "dev@test.io", Role.developer)
    res = client.post("/api/auth/login", json={"email": "dev@test.io", "password": PASSWORD})
    assert res.status_code == 200
    token = res.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200 and me.json()["email"] == "dev@test.io"


def test_login_wrong_password_is_401(client):
    make_user("Dev", "dev@test.io", Role.developer)
    res = client.post("/api/auth/login", json={"email": "dev@test.io", "password": "wrong-pass1"})
    assert res.status_code == 401


def test_protected_routes_require_valid_token(client):
    assert client.get("/api/tasks").status_code == 401
    assert client.get("/api/tasks", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_disabled_user_cannot_use_existing_token(client, world):
    admin, uid = world["h"]["admin"], world["ids"]["dev2"]
    assert client.delete(f"/api/users/{uid}", headers=admin).status_code == 204
    assert client.get("/api/auth/me", headers=world["h"]["dev2"]).status_code == 401
