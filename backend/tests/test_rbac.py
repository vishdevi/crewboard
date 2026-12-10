from datetime import date, timedelta


def test_only_admin_can_manage_users_and_projects(client, world):
    h = world["h"]
    body = {"name": "X project", "start_date": str(date.today()), "end_date": str(date.today())}
    for who in ("pm", "dev1"):
        assert client.post("/api/projects", headers=h[who], json=body).status_code == 403
    assert client.get("/api/users", headers=h["dev1"]).status_code == 403
    assert client.post("/api/users", headers=h["pm"], json={
        "name": "Sneaky", "email": "s@s.io", "password": "Passw0rd1", "role": "admin"}).status_code == 403


def test_developer_cannot_read_another_developers_task_by_id(client, world):
    task_id = world["task"]["id"]
    assert client.get(f"/api/tasks/{task_id}", headers=world["h"]["dev1"]).status_code == 200
    # dev2 is on the same project but the task is not theirs
    res = client.get(f"/api/tasks/{task_id}", headers=world["h"]["dev2"])
    assert res.status_code == 403
    assert client.get(f"/api/tasks/{task_id}/comments", headers=world["h"]["dev2"]).status_code == 403
    assert client.get(f"/api/tasks/{task_id}/activity", headers=world["h"]["dev2"]).status_code == 403
    assert client.post(f"/api/tasks/{task_id}/comments", headers=world["h"]["dev2"], json={"content": "hi"}).status_code == 403
    assert client.patch(f"/api/tasks/{task_id}/status", headers=world["h"]["dev2"], json={"status": "in_progress"}).status_code == 403


def test_task_list_is_scoped_even_when_filters_are_tampered(client, world):
    h, ids = world["h"], world["ids"]
    # asking for another developer's tasks returns nothing, never their data
    other = client.get("/api/tasks", headers=h["dev1"], params={"assignee_id": ids["dev2"]})
    assert other.json()["total"] == 0
    mine = client.get("/api/tasks", headers=h["dev1"])
    assert mine.json()["total"] == 1 and mine.json()["items"][0]["assignee"]["id"] == ids["dev1"]
    assert client.get("/api/tasks", headers=h["dev2"]).json()["total"] == 0


def test_project_manager_cannot_touch_other_managers_project(client, world):
    h, task_id, pid = world["h"], world["task"]["id"], world["project"]["id"]
    assert client.get(f"/api/tasks/{task_id}", headers=h["pm2"]).status_code == 403
    assert client.delete(f"/api/tasks/{task_id}", headers=h["pm2"]).status_code == 403
    assert client.get(f"/api/projects/{pid}", headers=h["pm2"]).status_code == 403
    assert client.get("/api/projects", headers=h["pm2"]).json()["total"] == 0
    res = client.post("/api/tasks", headers=h["pm2"], json={
        "title": "Not my project", "project_id": pid, "assignee_id": world["ids"]["dev1"],
        "due_date": str(date.today() + timedelta(days=2))})
    assert res.status_code == 403


def test_developer_status_rules(client, world):
    h, task_id = world["h"], world["task"]["id"]
    url = f"/api/tasks/{task_id}/status"
    assert client.patch(url, headers=h["dev1"], json={"status": "in_progress"}).status_code == 200
    assert client.patch(url, headers=h["dev1"], json={"status": "in_review"}).status_code == 200
    # Developers cannot complete their own work...
    assert client.patch(url, headers=h["dev1"], json={"status": "completed"}).status_code == 403
    # ...the project manager reviews and completes it.
    done = client.patch(url, headers=h["pm"], json={"status": "completed"})
    assert done.status_code == 200 and done.json()["status"] == "completed"
    assert client.patch(url, headers=h["dev1"], json={"status": "in_progress"}).status_code == 403


def test_developer_cannot_edit_or_delete_tasks(client, world):
    h, task_id = world["h"], world["task"]["id"]
    assert client.put(f"/api/tasks/{task_id}", headers=h["dev1"], json={"title": "Hacked title"}).status_code == 403
    assert client.delete(f"/api/tasks/{task_id}", headers=h["dev1"]).status_code == 403
    assert client.get("/api/dashboard/team-performance", headers=h["dev1"]).status_code == 403
