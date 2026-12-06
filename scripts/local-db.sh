#!/usr/bin/env bash
# Starts a throwaway local Postgres for development and tests (no Docker needed).
# It adds a small shim of Supabase's `auth` schema so the real migrations and RLS run unchanged.
set -euo pipefail
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
PORT="${LOCAL_DB_PORT:-54329}"
DATA="${LOCAL_DB_DIR:-/tmp/bookgerard-pg}"
DB="${LOCAL_DB_NAME:-bookgerard}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
run() { if [ "$(id -u)" = "0" ]; then su postgres -c "$*"; else bash -c "$*"; fi; }

if [ ! -d "$DATA" ]; then
  mkdir -p "$DATA"; [ "$(id -u)" = "0" ] && chown postgres "$DATA"
  run "$PGBIN/initdb -D $DATA -U postgres --auth=trust -E UTF8 >/dev/null"
fi
if ! run "$PGBIN/pg_ctl -D $DATA status >/dev/null 2>&1"; then
  run "$PGBIN/pg_ctl -D $DATA -o '-p $PORT -c listen_addresses=127.0.0.1' -l $DATA/log.txt -w start >/dev/null"
fi
if [ "${1:-}" = "reset" ]; then
  psql -h 127.0.0.1 -p "$PORT" -U postgres -qc "drop database if exists $DB" postgres
fi
if ! psql -h 127.0.0.1 -p "$PORT" -U postgres -tAc "select 1 from pg_database where datname='$DB'" postgres | grep -q 1; then
  psql -h 127.0.0.1 -p "$PORT" -U postgres -qc "create database $DB" postgres
  psql -h 127.0.0.1 -p "$PORT" -U postgres -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/local/auth_shim.sql" "$DB"
fi
echo "postgres://postgres@127.0.0.1:$PORT/$DB"
