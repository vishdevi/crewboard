from datetime import date, timedelta

from tests.conftest import make_user
from app.models import Role


def test_project_crud_search_and_filter(client, world):
    admin, pid = world["h"]["admin"], world["project"]["id"]
    assert world["project"]["manager"]["id"] == world["ids"]["pm"]
    assert len(world["project"]["developers"]) == 2

    upd = client.put(f"/api/projects/{pid}", headers=admin, json={"status": "active", "name": "Website relaunch"})
    assert upd.status_code == 200 and upd.json()["status"] == "active"

    assert client.get("/api/projects", headers=admin, params={"q": "relaunch"}).json()["total"] == 1
    assert client.get("/api/projects", headers=admin, params={"q": "nothing"}).json()["total"] == 0
    assert client.get("/api/projects", headers=admin, params={"status": "on_hold"}).json()["total"] == 0

    assert client.delete(f"/api/projects/{pid}", headers=admin).status_code == 204
    assert client.get(f"/api/projects/{pid}", headers=admin).status_code == 404
    assert client.get("/api/tasks", headers=admin).json()["total"] == 0  # tasks cascade


def test_project_validation(client, world):
    admin = world["h"]["admin"]
    bad_dates = client.post("/api/projects", headers=admin, json={
        "name": "Backwards", "start_date": "2026-05-10", "end_date": "2026-05-01"})
    assert bad_dates.status_code == 422
    dev = world["ids"]["dev1"]
    not_a_manager = client.post("/api/projects", headers=admin, json={
        "name": "Bad manager", "start_date": "2026-05-01", "end_date": "2026-05-10", "manager_id": dev})
    assert not_a_manager.status_code == 400


def test_task_crud_and_activity_history(client, world):
    h, ids, task = world["h"], world["ids"], world["task"]
    tid = task["id"]
    assert task["status"] == "pending" and task["priority"] == "high" and task["is_overdue"] is False

    upd = client.put(f"/api/tasks/{tid}", headers=h["pm"], json={
        "title": "Build the login page", "priority": "critical", "assignee_id": ids["dev2"]})
    assert upd.status_code == 200
    assert upd.json()["assignee"]["id"] == ids["dev2"] and upd.json()["priority"] == "critical"

    client.patch(f"/api/tasks/{tid}/status", headers=h["dev2"], json={"status": "in_progress"})
    feed = client.get(f"/api/tasks/{tid}/activity", headers=h["pm"]).json()
    actions = [a["action"] for a in feed["items"]]
    assert {"task_created", "assignee_changed", "status_changed", "task_updated"} <= set(actions)
    status_entry = next(a for a in feed["items"] if a["action"] == "status_changed")
    assert status_entry["user"]["id"] == ids["dev2"] and status_entry["created_at"]

    assert client.delete(f"/api/tasks/{tid}", headers=h["pm"]).status_code == 204
    assert client.get(f"/api/tasks/{tid}", headers=h["admin"]).status_code == 404


def test_task_assignment_rules(client, world):
    h, ids, pid = world["h"], world["ids"], world["project"]["id"]
    outsider = make_user("Outsider", "out@test.io", Role.developer)
    due = str(date.today() + timedelta(days=3))
    base = {"title": "Write docs", "project_id": pid, "due_date": due}
    # developer not on the project
    assert client.post("/api/tasks", headers=h["pm"], json={**base, "assignee_id": outsider}).status_code == 400
    # a project manager is not a valid assignee
    assert client.post("/api/tasks", headers=h["pm"], json={**base, "assignee_id": ids["pm"]}).status_code == 400
    assert client.post("/api/tasks", headers=h["pm"], json={**base, "assignee_id": ids["dev2"]}).status_code == 201


def test_task_invalid_input(client, world):
    h, ids, pid = world["h"], world["ids"], world["project"]["id"]
    res = client.post("/api/tasks", headers=h["pm"], json={
        "title": "ab", "project_id": pid, "assignee_id": ids["dev1"], "priority": "urgent",
        "start_date": "2026-06-10", "due_date": "2026-06-01"})
    assert res.status_code == 422
    assert client.post("/api/tasks", headers=h["pm"], json={
        "title": "Ghost project", "project_id": 9999, "assignee_id": ids["dev1"],
        "due_date": str(date.today() + timedelta(days=5))}).status_code == 404
    assert client.get("/api/tasks/not-a-number", headers=h["pm"]).status_code == 422


def test_overdue_filter_search_sort_and_pagination(client, world):
    h, ids, pid = world["h"], world["ids"], world["project"]["id"]
    today = date.today()
    for title, delta, prio in [("Fix login bug", -3, "critical"), ("Write tests", 10, "low"), ("Deploy app", 1, "medium")]:
        r = client.post("/api/tasks", headers=h["pm"], json={
            "title": title, "project_id": pid, "assignee_id": ids["dev1"], "priority": prio,
            "start_date": str(today - timedelta(days=10)), "due_date": str(today + timedelta(days=delta))})
        assert r.status_code == 201

    overdue = client.get("/api/tasks", headers=h["pm"], params={"overdue": True}).json()
    assert overdue["total"] == 1 and overdue["items"][0]["title"] == "Fix login bug" and overdue["items"][0]["is_overdue"]

    assert client.get("/api/tasks", headers=h["pm"], params={"q": "login"}).json()["total"] == 2
    assert client.get("/api/tasks", headers=h["pm"], params={"priority": "low"}).json()["total"] == 1

    asc = [t["title"] for t in client.get("/api/tasks", headers=h["pm"], params={"sort": "due_date"}).json()["items"]]
    assert asc[0] == "Fix login bug" and asc[-1] == "Write tests"
    desc = client.get("/api/tasks", headers=h["pm"], params={"sort": "-due_date"}).json()["items"]
    assert desc[0]["title"] == "Write tests"

    page = client.get("/api/tasks", headers=h["pm"], params={"page": 2, "page_size": 3}).json()
    assert page["total"] == 4 and page["pages"] == 2 and len(page["items"]) == 1


def test_comments_and_dashboard_statistics(client, world):
    h, tid = world["h"], world["task"]["id"]
    c1 = client.post(f"/api/tasks/{tid}/comments", headers=h["dev1"], json={"content": "Started on this."})
    c2 = client.post(f"/api/tasks/{tid}/comments", headers=h["pm"], json={"content": "Great, thanks!"})
    assert c1.status_code == 201 and c2.status_code == 201
    assert client.post(f"/api/tasks/{tid}/comments", headers=h["pm"], json={"content": "   "}).status_code == 422
    comments = client.get(f"/api/tasks/{tid}/comments", headers=h["dev1"]).json()
    assert [c["user"]["role"] for c in comments["items"]] == ["developer", "project_manager"]

    client.patch(f"/api/tasks/{tid}/status", headers=h["pm"], json={"status": "completed"})
    s = client.get("/api/dashboard/summary", headers=h["admin"]).json()
    assert s["total_projects"] == 1 and s["total_tasks"] == 1 and s["completed"] == 1
    assert s["completion_percentage"] == 100.0 and s["overdue"] == 0 and s["total_users"] == 5
    mine = client.get("/api/dashboard/summary", headers=h["dev2"]).json()
    assert mine["total_tasks"] == 0 and mine["completion_percentage"] == 0
    perf = client.get("/api/dashboard/team-performance", headers=h["admin"]).json()
    assert perf[0]["name"] == "Dev One" and perf[0]["completed"] == 1
    prog = client.get("/api/dashboard/project-progress", headers=h["pm"]).json()
    assert prog[0]["percentage"] == 100.0
