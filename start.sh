#!/usr/bin/env bash
# Starts the FastAPI backend and the Next.js frontend with one command.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT/.run"
BACKEND_DIR="$ROOT/backend"
FRONTEND_DIR="$ROOT/frontend"
VENV="$BACKEND_DIR/.venv"

red()   { printf '\033[31m%s\033[0m\n' "$*" >&2; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
info()  { printf '\033[36m==>\033[0m %s\n' "$*"; }
die()   { red "ERROR: $*"; exit 1; }

is_running() { [[ -f "$1" ]] && kill -0 "$(cat "$1")" 2>/dev/null; }

mkdir -p "$RUN_DIR"

# ---------- 1. configuration checks ----------
info "Checking configuration"
for cmd in python3 node npm curl; do
  command -v "$cmd" >/dev/null 2>&1 || die "'$cmd' is not installed (see README prerequisites)."
done
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || die "Python 3.10+ is required."
node -e 'process.exit(parseInt(process.versions.node) >= 18 ? 0 : 1)' || die "Node.js 18+ is required."

[[ -f "$ROOT/.env" ]] || die ".env not found. Run:  cp .env.example .env   then edit it."
set -a; # shellcheck disable=SC1091
source "$ROOT/.env"; set +a

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"
FRONTEND_MODE="${FRONTEND_MODE:-dev}"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:$BACKEND_PORT}"

[[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL is not set in .env."
{ [[ -n "${SECRET_KEY:-}" ]] && [[ "$SECRET_KEY" != "change-me" ]]; } || \
  die "SECRET_KEY is missing or still 'change-me'. Generate one: python3 -c \"import secrets; print(secrets.token_urlsafe(48))\""
[[ ${#SECRET_KEY} -ge 32 ]] || die "SECRET_KEY should be at least 32 characters."

if is_running "$RUN_DIR/backend.pid" || is_running "$RUN_DIR/frontend.pid"; then
  die "Services already appear to be running. Run ./stop.sh first."
fi
rm -f "$RUN_DIR/backend.pid" "$RUN_DIR/frontend.pid"

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
port_busy "$BACKEND_PORT"  && die "Port $BACKEND_PORT is already in use. Change BACKEND_PORT in .env."
port_busy "$FRONTEND_PORT" && die "Port $FRONTEND_PORT is already in use. Change FRONTEND_PORT in .env."

# ---------- 2. backend dependencies ----------
if [[ ! -d "$VENV" ]]; then
  info "Creating Python virtual environment"
  python3 -m venv "$VENV"
fi
REQ_STAMP="$VENV/.requirements.sha"
REQ_HASH="$(python3 -c "import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" "$BACKEND_DIR/requirements.txt")"
if [[ ! -f "$REQ_STAMP" || "$(cat "$REQ_STAMP")" != "$REQ_HASH" ]]; then
  info "Installing backend packages"
  "$VENV/bin/pip" install --quiet --upgrade pip
  "$VENV/bin/pip" install --quiet -r "$BACKEND_DIR/requirements.txt"
  echo "$REQ_HASH" > "$REQ_STAMP"
fi

# ---------- 3. database ----------
if [[ "$DATABASE_URL" == postgres* ]] && ! (cd "$BACKEND_DIR" && "$VENV/bin/python" -m app.check_db) 2>/dev/null; then
  if [[ "$DATABASE_URL" == *@localhost* || "$DATABASE_URL" == *@127.0.0.1* ]] && command -v docker >/dev/null 2>&1; then
    info "PostgreSQL is not reachable - starting it with Docker Compose"
    (cd "$ROOT" && docker compose up -d db) >/dev/null 2>&1 || (cd "$ROOT" && docker-compose up -d db) >/dev/null 2>&1 || true
  fi
fi
info "Waiting for the database"
for i in $(seq 1 30); do
  (cd "$BACKEND_DIR" && "$VENV/bin/python" -m app.check_db) 2>/dev/null && break
  [[ $i -eq 30 ]] && die "Cannot connect to the database from DATABASE_URL. Start PostgreSQL (docker compose up -d db) or use the SQLite URL in .env.example."
  sleep 1
done

# ---------- 4. frontend dependencies ----------
LOCK_STAMP="$FRONTEND_DIR/node_modules/.lock.sha"
LOCK_HASH="$(python3 -c "import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" "$FRONTEND_DIR/package-lock.json")"
if [[ ! -d "$FRONTEND_DIR/node_modules" || ! -f "$LOCK_STAMP" || "$(cat "$LOCK_STAMP")" != "$LOCK_HASH" ]]; then
  info "Installing frontend packages (npm ci)"
  (cd "$FRONTEND_DIR" && npm ci --no-audit --no-fund --loglevel=error)
  echo "$LOCK_HASH" > "$LOCK_STAMP"
fi

# ---------- 5. launch ----------
info "Starting backend on port $BACKEND_PORT"
(cd "$BACKEND_DIR" && exec nohup "$VENV/bin/uvicorn" app.main:app --host 0.0.0.0 --port "$BACKEND_PORT" \
  >"$RUN_DIR/backend.log" 2>&1) &
echo $! > "$RUN_DIR/backend.pid"

if [[ "$FRONTEND_MODE" == "prod" ]]; then
  info "Building frontend (production mode)"
  (cd "$FRONTEND_DIR" && npm run build >"$RUN_DIR/frontend-build.log" 2>&1) || die "Frontend build failed. See .run/frontend-build.log"
  FRONT_CMD=(npm run start -- -p "$FRONTEND_PORT")
else
  FRONT_CMD=(npm run dev -- -p "$FRONTEND_PORT")
fi
info "Starting frontend on port $FRONTEND_PORT ($FRONTEND_MODE mode)"
(cd "$FRONTEND_DIR" && exec nohup "${FRONT_CMD[@]}" >"$RUN_DIR/frontend.log" 2>&1) &
echo $! > "$RUN_DIR/frontend.pid"

# ---------- 6. wait until both answer ----------
wait_for() { # name url pidfile
  for _ in $(seq 1 90); do
    is_running "$3" || { red "$1 exited early. Last log lines:"; tail -n 20 "$RUN_DIR/$(basename "$3" .pid).log" >&2; "$ROOT/stop.sh" >/dev/null 2>&1 || true; exit 1; }
    curl -fsS -o /dev/null "$2" 2>/dev/null && return 0
    sleep 1
  done
  red "$1 did not become ready in time. See $RUN_DIR/*.log"; "$ROOT/stop.sh" >/dev/null 2>&1 || true; exit 1
}
wait_for "Backend"  "http://127.0.0.1:$BACKEND_PORT/health" "$RUN_DIR/backend.pid"
wait_for "Frontend" "http://127.0.0.1:$FRONTEND_PORT/login" "$RUN_DIR/frontend.pid"

green "Crewboard is running"
echo "  App:      http://localhost:$FRONTEND_PORT"
echo "  API:      http://localhost:$BACKEND_PORT"
echo "  Swagger:  http://localhost:$BACKEND_PORT/docs"
echo "  Logs:     $RUN_DIR/*.log      Stop with: ./stop.sh"
