#!/usr/bin/env bash
# Gracefully stops the services started by start.sh (and only those).
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT/.run"

descendants() { # print all descendant PIDs of $1 (children first would be nicer, order is fine for signals)
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do
    descendants "$child"
    echo "$child"
  done
}

stop_service() { # name pidfile
  local name="$1" pidfile="$2"
  if [[ ! -f "$pidfile" ]]; then echo "$name: not running (no PID file)"; return; fi
  local pid; pid="$(cat "$pidfile")"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    echo "$name: already stopped"; rm -f "$pidfile"; return
  fi
  local pids; pids="$(descendants "$pid") $pid"
  echo "$name: stopping (PID $pid and children)"
  kill -TERM $pids 2>/dev/null || true
  for _ in $(seq 1 20); do                       # wait up to 10s for a graceful exit
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.5
  done
  local left=""
  for p in $pids; do kill -0 "$p" 2>/dev/null && left="$left $p"; done
  if [[ -n "$left" ]]; then
    echo "$name: forcing stop of$left"
    kill -KILL $left 2>/dev/null || true
  fi
  rm -f "$pidfile"
}

stop_service "Frontend" "$RUN_DIR/frontend.pid"
stop_service "Backend"  "$RUN_DIR/backend.pid"
echo "Crewboard stopped."
