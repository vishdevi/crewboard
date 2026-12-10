"""Optional: fill the database with realistic demo data (handy for screenshots and the demo video).

    cd backend && source .venv/bin/activate && python seed_demo.py
"""
from datetime import date, timedelta

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.main import seed_admin
from app.models import ActivityLog, Comment, Priority, Project, ProjectStatus, Role, Task, TaskStatus, User
from app.security import hash_password

PASSWORD = "Demo@12345"
today = date.today()


def user(db, name, email, role):
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        return existing
    u = User(name=name, email=email, role=role, hashed_password=hash_password(PASSWORD))
    db.add(u)
    db.flush()
    return u


def main():
    Base.metadata.create_all(engine)
    seed_admin()
    with SessionLocal() as db:
        if db.scalar(select(Project.id).limit(1)):
            print("Projects already exist - skipping demo data.")
            return
        pm1 = user(db, "Priya Nair", "priya@crewboard.io", Role.project_manager)
        pm2 = user(db, "Marcus Lee", "marcus@crewboard.io", Role.project_manager)
        devs = [user(db, n, f"{n.split()[0].lower()}@crewboard.io", Role.developer)
                for n in ("Arjun Kumar", "Sara Ali", "Devika Rao", "Tom Becker")]

        projects = [
            Project(name="Customer portal", description="Self-service portal for invoices and support.",
                    status=ProjectStatus.active, start_date=today - timedelta(days=30),
                    end_date=today + timedelta(days=60), manager=pm1, developers=devs[:3]),
            Project(name="Mobile app v2", description="Rebuild of the mobile app with offline mode.",
                    status=ProjectStatus.active, start_date=today - timedelta(days=15),
                    end_date=today + timedelta(days=90), manager=pm2, developers=devs[1:]),
            Project(name="Data migration", description="Move legacy records to PostgreSQL.",
                    status=ProjectStatus.planning, start_date=today + timedelta(days=7),
                    end_date=today + timedelta(days=45), manager=pm1, developers=[devs[0], devs[3]]),
        ]
        db.add_all(projects)
        db.flush()

        spec = [  # project, title, dev, priority, status, start offset, due offset
            (0, "Design login screen", 0, Priority.high, TaskStatus.completed, -25, -15),
            (0, "Invoice list API", 1, Priority.high, TaskStatus.in_review, -14, -2),
            (0, "Ticket submission form", 2, Priority.medium, TaskStatus.in_progress, -7, 6),
            (0, "Email notifications", 0, Priority.low, TaskStatus.pending, -1, 20),
            (0, "Fix PDF export bug", 1, Priority.critical, TaskStatus.in_progress, -6, -1),
            (1, "Offline sync engine", 2, Priority.critical, TaskStatus.in_progress, -10, 14),
            (1, "Push notification setup", 3, Priority.medium, TaskStatus.pending, 0, 10),
            (1, "Onboarding screens", 1, Priority.low, TaskStatus.completed, -12, -4),
            (1, "Crash reporting", 3, Priority.high, TaskStatus.in_review, -8, 1),
            (2, "Schema mapping document", 0, Priority.medium, TaskStatus.pending, 7, 18),
            (2, "Write migration scripts", 3, Priority.high, TaskStatus.pending, 10, 30),
        ]
        for pi, title, di, prio, st, s, d in spec:
            p = projects[pi]
            task = Task(title=title, description=f"{title} for {p.name}.", project=p, assignee=devs[di],
                        created_by=p.manager, priority=prio, status=st,
                        start_date=today + timedelta(days=s), due_date=today + timedelta(days=d))
            task.activity.append(ActivityLog(user_id=p.manager.id, action="task_created",
                                             detail=f"Created the task and assigned it to {devs[di].name}."))
            if st != TaskStatus.pending:
                task.activity.append(ActivityLog(user_id=devs[di].id, action="status_changed",
                                                 detail=f"Status changed from Pending to {st.value.replace('_', ' ').title()}."))
                task.comments.append(Comment(user_id=devs[di].id, content="Picked this up, will share progress soon."))
                task.comments.append(Comment(user_id=p.manager.id, content="Sounds good - ping me if you get blocked."))
            db.add(task)
        db.commit()
        print(f"Demo data created. Log in with any demo account using password {PASSWORD}:")
        print("  priya@crewboard.io (project manager), arjun@crewboard.io (developer)")


if __name__ == "__main__":
    main()
