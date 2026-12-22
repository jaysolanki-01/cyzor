#!/usr/bin/env bash
# Prove a backup restores: load it into a SCRATCH database and compare row counts with the source.
#   SOURCE_URL=... SCRATCH_URL=postgresql://postgres@localhost:5432/cyzor_restore_check \
#     ./scripts/restore-check.sh backups/cyzor-....dump
# The scratch database is dropped and recreated, so it must be empty or disposable.
# Refuses anything that is not a local host unless ALLOW_REMOTE_SCRATCH=1.
set -euo pipefail
file="${1:?Usage: restore-check.sh <dump file>}"
: "${SOURCE_URL:?Set SOURCE_URL (the database that was backed up)}"
: "${SCRATCH_URL:?Set SCRATCH_URL (a disposable database)}"
host="$(printf '%s' "$SCRATCH_URL" | sed -E 's#^[a-z]+://([^@/]*@)?([^:/]+).*#\2#')"
if [[ "$host" != "localhost" && "$host" != "127.0.0.1" && "${ALLOW_REMOTE_SCRATCH:-}" != "1" ]]; then
  echo "Refusing: scratch host '$host' is not local." >&2; exit 1
fi
db="${SCRATCH_URL##*/}"; db="${db%%\?*}"
admin_url="${SCRATCH_URL%/*}/postgres"
case "$db" in *restore*|*scratch*|*test*) ;; *) echo "Refusing: scratch database name must contain restore, scratch or test." >&2; exit 1;; esac
psql "$admin_url" -v ON_ERROR_STOP=1 -qc "drop database if exists \"$db\" with (force)" -c "create database \"$db\""
# Roles Supabase provides may not exist in a plain scratch server.
for r in anon authenticated service_role; do psql "$admin_url" -qc "do \$\$ begin create role $r nologin; exception when duplicate_object then null; end \$\$"; done
psql "$SCRATCH_URL" -qc "create extension if not exists pgcrypto" || true
pg_restore --no-owner --no-privileges --dbname="$SCRATCH_URL" "$file" 2>restore.err || true
grep -vE 'already exists|extension|CREATE SCHEMA public|errors ignored|^$' restore.err >&2 || true; rm -f restore.err

count() { psql "$1" -Atc "select count(*) from $2"; }
status=0
for t in public.clients public.services public.task_templates public.client_services public.tasks public.task_events public.time_entries public.metrics public.reports public.profiles public.inbound_events auth.users; do
  a="$(count "$SOURCE_URL" "$t")"; b="$(count "$SCRATCH_URL" "$t")"
  if [[ "$a" == "$b" ]]; then printf '  ok    %-26s %s\n' "$t" "$a"; else printf '  FAIL  %-26s source=%s restored=%s\n' "$t" "$a" "$b"; status=1; fi
done
[[ $status == 0 ]] && echo "Restore check passed." || echo "Restore check FAILED." >&2
exit $status
