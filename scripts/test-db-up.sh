#!/usr/bin/env bash
# Start a throwaway local Postgres for DB tests (idempotent).
set -euo pipefail
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DATA="${CYZOR_PG_DATA:-/tmp/cyzor-pg}"
PORT="${CYZOR_PG_PORT:-54329}"
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }

if [ ! -d "$DATA" ]; then
  mkdir -p "$DATA"; [ "$(id -u)" = 0 ] && chown postgres "$DATA"
  run "$PG_BIN/initdb -D $DATA -A trust -U postgres >/dev/null"
fi
if ! "$PG_BIN/pg_isready" -q -p "$PORT" -h localhost; then
  run "$PG_BIN/pg_ctl -D $DATA -o '-p $PORT -c listen_addresses=localhost -k /tmp' -l $DATA/log -w start >/dev/null"
fi
echo "postgres ready on :$PORT"
