"""Used by start.sh: exit 0 when the configured database accepts connections."""
import sys

from sqlalchemy import text

from .database import engine

try:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
except Exception as exc:  # noqa: BLE001
    print(f"Database not reachable: {exc.__class__.__name__}", file=sys.stderr)
    sys.exit(1)
