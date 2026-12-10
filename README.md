# Crewboard: project and team management platform

Admins, project managers and developers manage projects, assign tasks, track progress and collaborate.
Built with **Next.js 14 (React, JavaScript, CSS)**, **FastAPI (Python)**, **PostgreSQL** and **JWT** authentication.

## Features at a glance

| Role | Can do |
|---|---|
| **Admin** | Create/manage users and roles, create/edit/delete projects, assign project managers and developers, see all projects and tasks, team performance and statistics |
| **Project manager** | See only the projects they manage, create/edit/delete tasks, assign them to developers on the project, set priority and deadlines, review work and mark it completed, comment |
| **Developer** | See only their own tasks, update status (Pending, In progress, In review), comment with progress updates, submit work for review, see personal statistics |

Access control is enforced **on the backend** (`backend/app/deps.py`), not by hiding buttons. Changing an ID in a request
returns `403`. Row-level scoping is applied to list endpoints too, so tampered filters cannot leak data.

## Prerequisites

- Python 3.10+ and `python3 -m venv`
- Node.js 18+ and npm
- PostgreSQL 14+ **or** Docker (the included `docker-compose.yml` runs PostgreSQL for you)
- bash and curl (macOS, Linux, or WSL on Windows)

## Quick start

### Option A: Run and debug in VS Code (recommended)

1. Open the project folder **`crewboard`** (the folder containing `backend/`, `frontend/`, and `.vscode/`) in VS Code (`File -> Open Folder...`).
2. Install the recommended extensions when prompted (Python, Pylance, Python Debugger, Prettier).
3. To start both servers at once:
   - **Tasks (no debugger):** Press `Ctrl+Shift+P` -> **Tasks: Run Task** -> **Crewboard: Start Full Stack**, or
   - **Debug (`F5`):** Open the **Run and Debug** panel (`Ctrl+Shift+D`), select **Crewboard: Full Stack (Backend + Frontend)**, and press `F5`.
4. Other built-in VS Code tasks (`Tasks: Run Task`):
   - **Crewboard: Run Backend Tests (pytest)** (`Ctrl+Shift+P` -> **Tasks: Run Test Task**)
   - **Crewboard: Build Frontend (Next.js)** (`Ctrl+Shift+B`)
   - **Crewboard: Seed Demo Data**

### Option B: Command line (Windows PowerShell)

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
powershell -ExecutionPolicy Bypass -File .\stop.ps1
```

### Option C: Command line (macOS / Linux / WSL)

```bash
git clone <your-repo-url> crewboard && cd crewboard
cp .env.example .env
# set SECRET_KEY (start.sh refuses to run with the placeholder):
python3 -c "import secrets; print(secrets.token_urlsafe(48))"   # paste into .env

docker compose up -d db      # skip if you already have PostgreSQL, see "Database options"
./start.sh                   # installs dependencies, checks config, starts both services
./stop.sh                    # stops everything it started
```

| Service | URL |
|---|---|
| App (Next.js) | http://localhost:3000 |
| API (FastAPI) | http://localhost:8000 |
| Swagger UI / ReDoc | http://localhost:8000/docs · http://localhost:8000/redoc |

Default admin (from `.env`): `admin@crewboard.io` / `Admin@12345`. **Change it** for anything beyond local use.

### Optional demo data (for screenshots and the demo video)

```bash
cd backend && source .venv/bin/activate && python seed_demo.py
```
Creates 2 project managers, 4 developers, 3 projects and 11 tasks. All demo accounts use password `Demo@12345`
(`priya@crewboard.io` is a project manager, `arjun@crewboard.io` a developer).

### What `start.sh` / `stop.sh` do

`start.sh` checks that python3/node/npm/curl exist and are recent enough, that `.env` exists with a real `SECRET_KEY`,
that the ports are free and that no earlier run is still active. It then creates `backend/.venv`, installs the pinned
requirements (only when they change), runs `npm ci` from the lockfile, makes sure the database is reachable (starting
the Docker PostgreSQL container if needed), launches both services in the background, waits until `/health` and the
login page respond, and prints the URLs. Logs go to `.run/*.log`.

`stop.sh` reads `.run/*.pid`, terminates each service **and its child processes** (SIGTERM, then SIGKILL after 10 s),
and removes the PID files. It never matches processes by name, so unrelated Python/Node processes are untouched.

Set `FRONTEND_MODE=prod` in `.env` to run `next build` + `next start` instead of the dev server.

### Database options

- **PostgreSQL (default):** `DATABASE_URL=postgresql+psycopg2://crewboard:crewboard@localhost:5432/crewboard`
- **SQLite (no install):** `DATABASE_URL=sqlite:///./crewboard.db`. Handy for a quick look; use PostgreSQL for the real thing.

Tables are created automatically on first start, and the admin account is seeded from `.env`.

## Running the tests

```bash
cd backend && source .venv/bin/activate   # created by start.sh (or: python3 -m venv .venv && pip install -r requirements.txt)
pytest -v
```
Tests run against an in-memory SQLite database, so no services are needed. Latest output: `docs/test-results.txt`
(**20 tests**: authentication, role-based authorization, project CRUD, task CRUD, task assignment, invalid input,
unauthorized access, overdue/filter/sort/pagination, comments, activity history and dashboard statistics).

## Project structure

```
crewboard/
├── start.sh / stop.sh            one-command run / graceful stop
├── .env.example  docker-compose.yml
├── backend/
│   ├── requirements.txt          pinned versions
│   ├── seed_demo.py              optional demo data
│   ├── app/
│   │   ├── main.py               app, CORS, lifespan (create tables + seed admin)
│   │   ├── config.py database.py models.py schemas.py security.py
│   │   ├── deps.py               auth + RBAC dependencies, row-level scopes
│   │   ├── exceptions.py         centralized exception handlers
│   │   └── routers/              auth, users, projects, tasks, collab (comments + activity), dashboard
│   └── tests/
├── frontend/
│   ├── package.json + package-lock.json
│   ├── app/                      Next.js App Router pages (login, register, dashboard, users, projects, tasks, profile)
│   ├── components/               AppShell, shared UI, forms, dashboards, TaskTable
│   ├── context/AuthContext.js    session + protected routes
│   └── lib/                      API client (JWT), formatting, hooks
└── docs/test-results.txt
```

## API overview (full interactive docs at `/docs`)

All errors share one shape: `{"detail": "...", "code": "...", "errors": [{"field", "message"}]}`.
List endpoints return `{items, total, page, page_size, pages}`.

| Group | Endpoints |
|---|---|
| Auth | `POST /api/auth/register` · `POST /api/auth/login` · `GET/PUT /api/auth/me` |
| Users (admin) | `GET/POST /api/users` · `GET/PUT/DELETE /api/users/{id}` (DELETE = deactivate) |
| Projects | `GET /api/projects?q=&status=&page=` · `POST` (admin) · `GET /{id}` · `PUT/DELETE /{id}` (admin) |
| Tasks | `GET /api/tasks?q=&status=&priority=&project_id=&overdue=&sort=&page=` · `POST` · `GET/PUT/DELETE /{id}` · `PATCH /{id}/status` |
| Comments | `GET/POST /api/tasks/{id}/comments` |
| Activity | `GET /api/tasks/{id}/activity` · `GET /api/activity` (admin) |
| Dashboard | `GET /api/dashboard/summary` · `/team-performance` · `/project-progress` |

Status codes: `200/201/204` success, `401` missing/invalid/expired token, `403` not allowed, `404` not found,
`409` duplicate, `422` validation failed.

### Security decisions

- Passwords hashed with **bcrypt**; JWT (HS256) with expiry; role is re-read from the database on every request, so
  deactivating a user or changing a role takes effect immediately.
- Public registration always creates a **developer**; only an admin can create managers/admins.
- Developers cannot mark tasks *Completed* (they submit for review, the manager approves) and cannot edit or delete tasks.
- Managers can only assign tasks to active developers who belong to that project.
- Deleting a user is a soft delete, so history and comments stay intact.

## Database design

```
users ──< projects (manager_id)            project_members (project_id, user_id)  >── users (developers)
projects ──< tasks ──< comments
                   └─< activity_logs        tasks.assignee_id / created_by_id, comments.user_id, activity_logs.user_id  →  users
```

| Table | Key columns | Validation |
|---|---|---|
| `users` | id, name, email (unique), hashed_password, role, is_active, created_at | unique email, role enum |
| `projects` | id, name, description, status, start_date, end_date, manager_id → users, created/updated_at | `CHECK end_date >= start_date` |
| `project_members` | (project_id, user_id) composite PK, both FKs `ON DELETE CASCADE` | no duplicates by PK |
| `tasks` | id, title, description, project_id, assignee_id, created_by_id, priority, status, start/due date, created/updated_at | `CHECK due_date >= start_date`, enums |
| `comments` | id, task_id, user_id, content, created_at | FK cascade from task |
| `activity_logs` | id, task_id, user_id, action, detail, created_at | FK cascade from task |

Deleting a project cascades to its tasks, comments and activity (enforced by the database, and PRAGMA-enabled on SQLite).

### Indexing decisions

| Index | Why |
|---|---|
| `users.email` (unique) | login lookup and duplicate prevention |
| `users.role` | admin user filters and the "developers" picker |
| `projects.manager_id` | a manager's project scope (`WHERE manager_id = ?`) on every request they make |
| `projects.status`, `projects.name` | project filter and search |
| `project_members.user_id` (+ PK on `project_id, user_id`) | "which projects is this developer on?" and "who is on this project?" |
| `tasks (assignee_id, status)` | developer's task list and personal statistics, which filter by assignee and group by status |
| `tasks (project_id, status)` | project task lists, manager scope and progress counts |
| `tasks.due_date` | default sort and overdue queries (`due_date < today AND status != completed`) |
| `tasks.priority`, `tasks.title` | priority filter; title index helps exact/prefix lookups |
| `comments (task_id, created_at)` | a task's comment thread, already in display order |
| `activity_logs (task_id, created_at)` and `created_at` | a task's history timeline and the admin's global recent-activity feed |

Query efficiency: lists use `joinedload` for single related rows and `selectinload` for collections (no N+1); project
task counts come from a single `GROUP BY` for the whole page; dashboards use grouped aggregate queries, never loops.
`ilike '%term%'` searches are fine at this scale; at larger scale switch to PostgreSQL `pg_trgm` GIN indexes.

## Submission checklist

- [x] Frontend and backend source, `requirements.txt`, `package.json` + lockfile, `.env.example`, `start.sh`, `stop.sh`
- [x] Database schema (above) and indexing rationale
- [x] Swagger at `/docs`, tests and output in `docs/test-results.txt`
- [ ] Push to GitHub and add the repository link
- [ ] Add screenshots of the major pages to `docs/screenshots/` (use the demo data)
- [ ] Record the short demo video (suggested flow: admin creates a project and users, PM creates and assigns a task, developer starts it and submits for review, PM approves, show dashboards and the 403 on another user's task)

## Troubleshooting

- **"SECRET_KEY is missing or still 'change-me'"**: generate one (see Quick start).
- **"Cannot connect to the database"**: run `docker compose up -d db`, or switch to the SQLite URL in `.env`.
- **Port already in use**: change `BACKEND_PORT` / `FRONTEND_PORT` in `.env` (and keep `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` in sync).
- **Login works but pages show "Cannot reach the server"**: `NEXT_PUBLIC_API_URL` must be the URL your *browser* can reach.
